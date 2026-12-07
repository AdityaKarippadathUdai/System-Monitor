use super::models::{
    DnsMessageSummary, DnsObservationSource, DnsTransaction, DnsTransactionDetails,
    DnsTransactionStatus, DnsTransport,
};
use super::parser::{extract_tld, ExtractedDnsWireMessage};
use std::collections::{HashMap, VecDeque};
use std::time::{Duration, Instant};

const DEFAULT_PENDING_TIMEOUT_MS: u64 = 5_000;
const MAX_PENDING_ENTRIES: usize = 2_048;

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct PendingKey {
    pub transaction_id: u16,
    pub client_ip: String,
    pub client_port: u16,
    pub server_ip: String,
    pub server_port: u16,
    pub transport: DnsTransport,
}

#[derive(Debug, Clone)]
pub struct PendingEntry {
    pub record_id: u64,
    pub sent_monotonic: Instant,
    pub query_message: DnsMessageSummary,
    pub domain: String,
    pub query_type: String,
}

#[derive(Debug, Clone)]
pub struct StoredDnsRecord {
    pub transaction: DnsTransaction,
    pub query_message: Option<DnsMessageSummary>,
    pub response_message: Option<DnsMessageSummary>,
    pub correlation_note: String,
}

pub struct DnsCorrelator {
    next_id: u64,
    max_records: usize,
    pending_timeout: Duration,
    pending: HashMap<PendingKey, PendingEntry>,
    records: VecDeque<StoredDnsRecord>,
    id_index: HashMap<u64, usize>,
}

impl DnsCorrelator {
    pub fn new(max_records: usize) -> Self {
        Self {
            next_id: 1,
            max_records: max_records.max(100),
            pending_timeout: Duration::from_millis(DEFAULT_PENDING_TIMEOUT_MS),
            pending: HashMap::new(),
            records: VecDeque::with_capacity(max_records.min(1024)),
            id_index: HashMap::new(),
        }
    }

    pub fn set_max_records(&mut self, max_records: usize) {
        self.max_records = max_records.clamp(200, 50_000);
        self.trim_records();
    }

    pub fn set_next_id_at_least(&mut self, min_next_id: u64) {
        if self.next_id < min_next_id {
            self.next_id = min_next_id;
        }
    }

    pub fn clear(&mut self) {
        self.pending.clear();
        self.records.clear();
        self.id_index.clear();
    }

    pub fn process_wire_message(
        &mut self,
        wire: ExtractedDnsWireMessage,
        wall_ms: u64,
        mono_now: Instant,
        interface_name: Option<String>,
        source: DnsObservationSource,
    ) -> Option<DnsTransaction> {
        self.sweep_timeouts(mono_now, wall_ms);

        if !wire.message.is_response {
            self.handle_query(wire, wall_ms, mono_now, interface_name, source)
        } else {
            self.handle_response(wire, wall_ms, mono_now, interface_name, source)
        }
    }

    fn handle_query(
        &mut self,
        wire: ExtractedDnsWireMessage,
        wall_ms: u64,
        mono_now: Instant,
        interface_name: Option<String>,
        source: DnsObservationSource,
    ) -> Option<DnsTransaction> {
        let first_q = wire.message.questions.first();
        let domain = first_q
            .map(|q| q.name.clone())
            .unwrap_or_else(|| "<unknown>".to_string());
        let query_type = first_q
            .map(|q| q.qtype.clone())
            .unwrap_or_else(|| "UNKNOWN".to_string());
        let query_class = first_q
            .map(|q| q.qclass.clone())
            .unwrap_or_else(|| "IN".to_string());

        let key = PendingKey {
            transaction_id: wire.message.transaction_id,
            client_ip: wire.src_ip.clone(),
            client_port: wire.src_port,
            server_ip: wire.dst_ip.clone(),
            server_port: wire.dst_port,
            transport: wire.transport,
        };

        // Check if this exact tuple already has a pending unresolved query -> genuine retransmission
        if let Some(existing_pending) = self.pending.get(&key) {
            if existing_pending.domain == domain && existing_pending.query_type == query_type {
                let rec_id = existing_pending.record_id;
                if let Some(rec) = self.find_record_mut(rec_id) {
                    rec.transaction.retransmission_count =
                        rec.transaction.retransmission_count.saturating_add(1);
                    rec.transaction.timestamp_ms = wall_ms;
                    rec.correlation_note = format!(
                        "Query retransmitted ({}x) before a matching response was observed on {:?}.",
                        rec.transaction.retransmission_count, wire.transport
                    );
                    return Some(rec.transaction.clone());
                }
            } else {
                // TX ID reused quickly on same tuple for a different question — retire old entry as pending/unmatched
                if let Some(old) = self.pending.remove(&key) {
                    if let Some(rec) = self.find_record_mut(old.record_id) {
                        if rec.transaction.status == DnsTransactionStatus::Pending {
                            rec.transaction.status = DnsTransactionStatus::Timeout;
                            rec.transaction.answer_summary =
                                "No response observed before transaction ID reuse".to_string();
                            rec.correlation_note =
                                "Transaction ID was reused by the client before a response was captured."
                                    .to_string();
                        }
                    }
                }
            }
        }

        if self.pending.len() >= MAX_PENDING_ENTRIES {
            // Evict oldest pending entry gracefully
            if let Some(oldest_key) = self
                .pending
                .iter()
                .min_by_key(|(_, v)| v.sent_monotonic)
                .map(|(k, _)| k.clone())
            {
                self.pending.remove(&oldest_key);
            }
        }

        let id = self.next_id;
        self.next_id += 1;

        let tx = DnsTransaction {
            id,
            timestamp_ms: wall_ms,
            response_timestamp_ms: None,
            transaction_id: wire.message.transaction_id,
            domain: domain.clone(),
            tld: extract_tld(&domain),
            query_type: query_type.clone(),
            query_class,
            client_ip: Some(wire.src_ip),
            client_port: Some(wire.src_port),
            dns_server: wire.dst_ip,
            server_port: Some(wire.dst_port),
            transport: wire.transport,
            status: DnsTransactionStatus::Pending,
            response_code: None,
            response_time_ms: None,
            answer_summary: "Pending response".to_string(),
            resolved_ips: Vec::new(),
            retransmission_count: 0,
            truncated: wire.message.truncated,
            observation_source: source,
            interface_name,
            query_size_bytes: wire.message.packet_size_bytes,
            response_size_bytes: None,
            min_ttl: None,
            process_name: None,
        };

        self.pending.insert(
            key,
            PendingEntry {
                record_id: id,
                sent_monotonic: mono_now,
                query_message: wire.message.clone(),
                domain,
                query_type,
            },
        );

        self.push_record(StoredDnsRecord {
            transaction: tx.clone(),
            query_message: Some(wire.message),
            response_message: None,
            correlation_note:
                "DNS query observed on wire; waiting for correlated response with matching transaction ID and endpoints."
                    .to_string(),
        });

        Some(tx)
    }

    fn handle_response(
        &mut self,
        wire: ExtractedDnsWireMessage,
        wall_ms: u64,
        mono_now: Instant,
        interface_name: Option<String>,
        source: DnsObservationSource,
    ) -> Option<DnsTransaction> {
        let lookup_key = PendingKey {
            transaction_id: wire.message.transaction_id,
            client_ip: wire.dst_ip.clone(),
            client_port: wire.dst_port,
            server_ip: wire.src_ip.clone(),
            server_port: wire.src_port,
            transport: wire.transport,
        };

        let answer_summary = build_answer_summary(&wire.message);
        let resolved_ips = extract_resolved_ips(&wire.message);
        let min_ttl = wire
            .message
            .answers
            .iter()
            .map(|a| a.ttl)
            .min();

        let status = if wire.message.truncated {
            DnsTransactionStatus::Truncated
        } else {
            DnsTransactionStatus::Completed
        };

        if let Some(pending_entry) = self.pending.remove(&lookup_key) {
            // Confirm question name alignment when question section is present in response
            let question_matches = wire.message.questions.is_empty()
                || wire
                    .message
                    .questions
                    .iter()
                    .any(|q| q.name.eq_ignore_ascii_case(&pending_entry.domain));

            if question_matches {
                let rtt_ms = mono_now
                    .saturating_duration_since(pending_entry.sent_monotonic)
                    .as_secs_f64()
                    * 1000.0;
                let rtt_rounded = (rtt_ms * 100.0).round() / 100.0;

                if let Some(rec) = self.find_record_mut(pending_entry.record_id) {
                    rec.transaction.response_timestamp_ms = Some(wall_ms);
                    rec.transaction.status = status;
                    rec.transaction.response_code = Some(wire.message.rcode.clone());
                    rec.transaction.response_time_ms = Some(rtt_rounded);
                    rec.transaction.answer_summary = answer_summary;
                    rec.transaction.resolved_ips = resolved_ips;
                    rec.transaction.truncated = rec.transaction.truncated || wire.message.truncated;
                    rec.transaction.response_size_bytes = Some(wire.message.packet_size_bytes);
                    rec.transaction.min_ttl = min_ttl;
                    rec.response_message = Some(wire.message);
                    rec.correlation_note =
                        "Correlated query and response via transaction ID, 4-tuple endpoints, transport, and monotonic clock."
                            .to_string();
                    return Some(rec.transaction.clone());
                }
            } else {
                // Reinsert if question didn't match (rare TX ID collision)
                self.pending.insert(lookup_key, pending_entry);
            }
        }

        // Unmatched response (capture started mid-flight, or response without observed query):
        // Record honestly with response_time_ms = None so RTT is never fabricated!
        let first_q = wire.message.questions.first();
        let domain = first_q
            .map(|q| q.name.clone())
            .or_else(|| wire.message.answers.first().map(|a| a.name.clone()))
            .unwrap_or_else(|| "<unknown>".to_string());
        let query_type = first_q
            .map(|q| q.qtype.clone())
            .or_else(|| wire.message.answers.first().map(|a| a.rtype.clone()))
            .unwrap_or_else(|| "UNKNOWN".to_string());
        let query_class = first_q
            .map(|q| q.qclass.clone())
            .unwrap_or_else(|| "IN".to_string());

        let id = self.next_id;
        self.next_id += 1;

        let tx = DnsTransaction {
            id,
            timestamp_ms: wall_ms,
            response_timestamp_ms: Some(wall_ms),
            transaction_id: wire.message.transaction_id,
            domain: domain.clone(),
            tld: extract_tld(&domain),
            query_type,
            query_class,
            client_ip: Some(wire.dst_ip),
            client_port: Some(wire.dst_port),
            dns_server: wire.src_ip,
            server_port: Some(wire.src_port),
            transport: wire.transport,
            status,
            response_code: Some(wire.message.rcode.clone()),
            response_time_ms: None,
            answer_summary,
            resolved_ips,
            retransmission_count: 0,
            truncated: wire.message.truncated,
            observation_source: source,
            interface_name,
            query_size_bytes: 0,
            response_size_bytes: Some(wire.message.packet_size_bytes),
            min_ttl,
            process_name: None,
        };

        self.push_record(StoredDnsRecord {
            transaction: tx.clone(),
            query_message: None,
            response_message: Some(wire.message),
            correlation_note:
                "Response observed without matching prior query in this session; response time is marked unavailable."
                    .to_string(),
        });

        Some(tx)
    }

    pub fn sweep_timeouts(&mut self, mono_now: Instant, wall_ms: u64) -> Vec<DnsTransaction> {
        let timeout = self.pending_timeout;
        let expired_keys: Vec<PendingKey> = self
            .pending
            .iter()
            .filter(|(_, entry)| mono_now.saturating_duration_since(entry.sent_monotonic) >= timeout)
            .map(|(k, _)| k.clone())
            .collect();

        let mut updated = Vec::new();
        for k in expired_keys {
            if let Some(entry) = self.pending.remove(&k) {
                if let Some(rec) = self.find_record_mut(entry.record_id) {
                    if rec.transaction.status == DnsTransactionStatus::Pending {
                        rec.transaction.status = DnsTransactionStatus::Timeout;
                        rec.transaction.response_timestamp_ms = Some(wall_ms);
                        rec.transaction.answer_summary =
                            "No response observed within timeout window (not necessarily a DNS error)".to_string();
                        rec.correlation_note =
                            "No response packet was observed within 5s. Packet capture might have missed a fallback route, TCP switch, or encrypted path."
                                .to_string();
                        updated.push(rec.transaction.clone());
                    }
                }
            }
        }
        updated
    }

    fn push_record(&mut self, rec: StoredDnsRecord) {
        let id = rec.transaction.id;
        self.records.push_back(rec);
        let idx = self.records.len() - 1;
        self.id_index.insert(id, idx);
        self.trim_records();
    }

    fn trim_records(&mut self) {
        let mut popped = 0usize;
        while self.records.len() > self.max_records {
            if let Some(removed) = self.records.pop_front() {
                self.id_index.remove(&removed.transaction.id);
                popped += 1;
            }
        }
        if popped > 0 {
            self.rebuild_index();
        }
    }

    fn rebuild_index(&mut self) {
        self.id_index.clear();
        for (idx, rec) in self.records.iter().enumerate() {
            self.id_index.insert(rec.transaction.id, idx);
        }
    }

    fn find_record_mut(&mut self, id: u64) -> Option<&mut StoredDnsRecord> {
        let &idx = self.id_index.get(&id)?;
        self.records.get_mut(idx)
    }

    pub fn transactions(&self) -> Vec<DnsTransaction> {
        self.records.iter().map(|r| r.transaction.clone()).collect()
    }

    pub fn get_details(&self, id: u64) -> Option<DnsTransactionDetails> {
        let idx = *self.id_index.get(&id)?;
        let rec = self.records.get(idx)?;
        Some(DnsTransactionDetails {
            transaction: rec.transaction.clone(),
            query_message: rec.query_message.clone(),
            response_message: rec.response_message.clone(),
            correlation_note: rec.correlation_note.clone(),
            visibility_note: match rec.transaction.observation_source {
                DnsObservationSource::PacketCapture => {
                    "Observed via plaintext OS packet capture (DoH/DoT/DoQ encrypted DNS traffic cannot be decrypted or inspected here)."
                        .to_string()
                }
                DnsObservationSource::DiagnosticProbe => {
                    "Observed via user-triggered diagnostic DNS probe."
                        .to_string()
                }
                _ => "Visibility depends on operating system telemetry.".to_string(),
            },
        })
    }

    pub fn len(&self) -> usize {
        self.records.len()
    }

    pub fn pending_count(&self) -> usize {
        self.pending.len()
    }
}

fn build_answer_summary(msg: &DnsMessageSummary) -> String {
    if msg.truncated && msg.answers.is_empty() {
        return format!("Truncated ({}, TC=1); client may retry via TCP", msg.rcode);
    }
    if msg.answers.is_empty() {
        if msg.rcode == "NOERROR" {
            return "NOERROR (0 answers)".to_string();
        }
        return format!("{} (0 answers)", msg.rcode);
    }
    let parts: Vec<String> = msg
        .answers
        .iter()
        .take(3)
        .map(|a| format!("{} {}", a.rtype, a.summary))
        .collect();
    let mut summary = parts.join(", ");
    if msg.answers.len() > 3 {
        summary.push_str(&format!(" (+{} more)", msg.answers.len() - 3));
    }
    summary
}

fn extract_resolved_ips(msg: &DnsMessageSummary) -> Vec<String> {
    let mut ips = Vec::new();
    for rr in &msg.answers {
        if rr.rtype == "A" || rr.rtype == "AAAA" {
            if !rr.summary.starts_with('<') && !ips.contains(&rr.summary) {
                ips.push(rr.summary.clone());
            }
        }
    }
    ips
}
