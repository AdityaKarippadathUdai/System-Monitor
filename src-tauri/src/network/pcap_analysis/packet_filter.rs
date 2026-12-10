use super::models::{PcapFilter, PcapPacket, StoredPcapPacket};

#[derive(Debug, Clone)]
enum Token {
    Ident(String),
    Str(String),
    Op(String),
    And,
    Or,
    Not,
    LParen,
    RParen,
}

#[derive(Debug, Clone)]
pub enum FilterExpr {
    Or(Box<FilterExpr>, Box<FilterExpr>),
    And(Box<FilterExpr>, Box<FilterExpr>),
    Not(Box<FilterExpr>),
    Predicate {
        field: String,
        op: String,
        value: String,
    },
}

pub fn compile_display_expression(raw: &str) -> Result<Option<FilterExpr>, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(None);
    }
    let tokens = tokenize(trimmed)?;
    if tokens.is_empty() {
        return Ok(None);
    }
    let mut pos = 0usize;
    let expr = parse_or(&tokens, &mut pos)?;
    if pos != tokens.len() {
        return Err(format!(
            "Unexpected token near position {} in filter expression.",
            pos + 1
        ));
    }
    Ok(Some(expr))
}

pub fn validate_and_count(packets: &[StoredPcapPacket], filter: &PcapFilter) -> (bool, Option<String>, usize) {
    let compiled = match filter.expression.as_deref() {
        Some(expr) => match compile_display_expression(expr) {
            Ok(e) => e,
            Err(err) => return (false, Some(err), 0),
        },
        None => None,
    };

    let matched = packets
        .iter()
        .filter(|p| matches_filter(p, filter, compiled.as_ref()))
        .count();
    (true, None, matched)
}

pub fn matches_filter(
    stored: &StoredPcapPacket,
    filter: &PcapFilter,
    compiled_expr: Option<&FilterExpr>,
) -> bool {
    let p = &stored.packet;

    if let Some(expr) = compiled_expr {
        if !eval_expr(expr, p) {
            return false;
        }
    }

    if let Some(proto) = filter.protocol.as_deref() {
        let q = proto.trim();
        if !q.is_empty() && !q.eq_ignore_ascii_case("all") {
            let match_p = p.protocol_label.eq_ignore_ascii_case(q)
                || p.protocol.eq_ignore_ascii_case(q)
                || p.transport_layer
                    .as_deref()
                    .map(|t| t.eq_ignore_ascii_case(q))
                    .unwrap_or(false)
                || p.network_layer
                    .as_deref()
                    .map(|n| n.eq_ignore_ascii_case(q))
                    .unwrap_or(false);
            if !match_p {
                return false;
            }
        }
    }

    if let Some(dir) = filter.direction.as_deref() {
        let q = dir.trim();
        if !q.is_empty() && !q.eq_ignore_ascii_case("all") && !p.direction.eq_ignore_ascii_case(q) {
            return false;
        }
    }

    if let Some(sip) = filter.source_ip.as_deref() {
        let q = sip.trim();
        if !q.is_empty() && !p.source_address.contains(q) {
            return false;
        }
    }

    if let Some(dip) = filter.destination_ip.as_deref() {
        let q = dip.trim();
        if !q.is_empty() && !p.destination_address.contains(q) {
            return false;
        }
    }

    if let Some(sp) = filter.source_port {
        if p.source_port != Some(sp) {
            return false;
        }
    }

    if let Some(dp) = filter.destination_port {
        if p.destination_port != Some(dp) {
            return false;
        }
    }

    if let Some(flag) = filter.tcp_flag.as_deref() {
        let q = flag.trim().to_ascii_uppercase();
        if !q.is_empty() && q != "ALL" {
            let has = p
                .tcp_flags
                .as_deref()
                .map(|f| f.split(',').any(|part| part.trim() == q))
                .unwrap_or(false);
            if !has {
                return false;
            }
        }
    }

    if let Some(min_sz) = filter.min_size {
        if p.length < min_sz {
            return false;
        }
    }

    if let Some(max_sz) = filter.max_size {
        if p.length > max_sz {
            return false;
        }
    }

    if let Some(start_ms) = filter.start_ms {
        if p.timestamp_ms < start_ms {
            return false;
        }
    }

    if let Some(end_ms) = filter.end_ms {
        if p.timestamp_ms > end_ms {
            return false;
        }
    }

    if let Some(dom) = filter.dns_domain.as_deref() {
        let q = dom.trim().to_ascii_lowercase();
        if !q.is_empty() {
            let m = p
                .dns_query_name
                .as_deref()
                .map(|d| d.to_ascii_lowercase().contains(&q))
                .unwrap_or(false);
            if !m {
                return false;
            }
        }
    }

    if let Some(cid) = filter.conversation_id.as_deref() {
        let q = cid.trim();
        if !q.is_empty() && p.conversation_id.as_deref() != Some(q) {
            return false;
        }
    }

    if filter.malformed_only == Some(true) && !p.malformed && !p.truncated {
        return false;
    }

    if let Some(search) = filter.search.as_deref() {
        let q = search.trim().to_ascii_lowercase();
        if !q.is_empty() {
            let matched = p.source_address.to_ascii_lowercase().contains(&q)
                || p.destination_address.to_ascii_lowercase().contains(&q)
                || p.protocol_label.to_ascii_lowercase().contains(&q)
                || p.info.to_ascii_lowercase().contains(&q)
                || p.dns_query_name
                    .as_deref()
                    .map(|d| d.to_ascii_lowercase().contains(&q))
                    .unwrap_or(false)
                || p.tls_sni
                    .as_deref()
                    .map(|s| s.to_ascii_lowercase().contains(&q))
                    .unwrap_or(false)
                || p.source_port.map(|v| v.to_string() == q).unwrap_or(false)
                || p.destination_port.map(|v| v.to_string() == q).unwrap_or(false);
            if !matched {
                return false;
            }
        }
    }

    true
}

fn eval_expr(expr: &FilterExpr, p: &PcapPacket) -> bool {
    match expr {
        FilterExpr::Or(l, r) => eval_expr(l, p) || eval_expr(r, p),
        FilterExpr::And(l, r) => eval_expr(l, p) && eval_expr(r, p),
        FilterExpr::Not(inner) => !eval_expr(inner, p),
        FilterExpr::Predicate { field, op, value } => eval_predicate(field, op, value, p),
    }
}

fn eval_predicate(field: &str, op: &str, value: &str, p: &PcapPacket) -> bool {
    let f = field.to_ascii_lowercase();
    let v = value.trim();
    let vl = v.to_ascii_lowercase();

    match f.as_str() {
        "proto" | "protocol" => {
            let eq = p.protocol_label.eq_ignore_ascii_case(v)
                || p.protocol.eq_ignore_ascii_case(v)
                || p.transport_layer
                    .as_deref()
                    .map(|t| t.eq_ignore_ascii_case(v))
                    .unwrap_or(false);
            if op == "!=" {
                !eq
            } else if op == "~" {
                p.protocol_label.to_ascii_lowercase().contains(&vl)
            } else {
                eq
            }
        }
        "ip.src" | "src.ip" => match_str_field(&p.source_address, op, v),
        "ip.dst" | "dst.ip" => match_str_field(&p.destination_address, op, v),
        "ip.addr" | "ip" => match op {
            "!=" => !p.source_address.eq_ignore_ascii_case(v) && !p.destination_address.eq_ignore_ascii_case(v),
            "~" => p.source_address.contains(v) || p.destination_address.contains(v),
            _ => p.source_address.eq_ignore_ascii_case(v) || p.destination_address.eq_ignore_ascii_case(v),
        },
        "port.src" | "src.port" => match_num_opt(p.source_port.map(u64::from), op, v),
        "port.dst" | "dst.port" => match_num_opt(p.destination_port.map(u64::from), op, v),
        "port" => {
            let target = v.parse::<u16>().ok();
            match (target, op) {
                (Some(t), "!=") => p.source_port != Some(t) && p.destination_port != Some(t),
                (Some(t), "==") => p.source_port == Some(t) || p.destination_port == Some(t),
                _ => match_num_opt(p.source_port.map(u64::from), op, v)
                    || match_num_opt(p.destination_port.map(u64::from), op, v),
            }
        }
        "tcp.flag" | "tcp.flags" => {
            let has = p
                .tcp_flags
                .as_deref()
                .map(|fl| fl.split(',').any(|x| x.trim().eq_ignore_ascii_case(v)))
                .unwrap_or(false);
            if op == "!=" { !has } else { has }
        }
        "dns.domain" | "dns" => match p.dns_query_name.as_deref() {
            Some(dom) => match_str_field(dom, if op == "==" { "==" } else { "~" }, v),
            None => op == "!=",
        },
        "tls.sni" => match p.tls_sni.as_deref() {
            Some(sni) => match_str_field(sni, op, v),
            None => op == "!=",
        },
        "len" | "length" | "size" => match_num_opt(Some(u64::from(p.length)), op, v),
        "malformed" => {
            let want = vl == "true" || vl == "1";
            if op == "!=" { p.malformed != want } else { p.malformed == want }
        }
        "truncated" => {
            let want = vl == "true" || vl == "1";
            if op == "!=" { p.truncated != want } else { p.truncated == want }
        }
        "info" => match_str_field(&p.info, op, v),
        _ => false,
    }
}

fn match_str_field(actual: &str, op: &str, val: &str) -> bool {
    match op {
        "!=" => !actual.eq_ignore_ascii_case(val),
        "~" => actual.to_ascii_lowercase().contains(&val.to_ascii_lowercase()),
        _ => actual.eq_ignore_ascii_case(val),
    }
}

fn match_num_opt(actual: Option<u64>, op: &str, val: &str) -> bool {
    let Ok(target) = val.parse::<u64>() else {
        return false;
    };
    let Some(a) = actual else {
        return op == "!=";
    };
    match op {
        "==" => a == target,
        "!=" => a != target,
        ">" => a > target,
        ">=" => a >= target,
        "<" => a < target,
        "<=" => a <= target,
        _ => false,
    }
}

fn tokenize(input: &str) -> Result<Vec<Token>, String> {
    let mut tokens = Vec::new();
    let chars: Vec<char> = input.chars().collect();
    let mut i = 0usize;

    while i < chars.len() {
        let ch = chars[i];
        if ch.is_whitespace() {
            i += 1;
            continue;
        }
        if ch == '(' {
            tokens.push(Token::LParen);
            i += 1;
            continue;
        }
        if ch == ')' {
            tokens.push(Token::RParen);
            i += 1;
            continue;
        }
        if ch == '&' && i + 1 < chars.len() && chars[i + 1] == '&' {
            tokens.push(Token::And);
            i += 2;
            continue;
        }
        if ch == '|' && i + 1 < chars.len() && chars[i + 1] == '|' {
            tokens.push(Token::Or);
            i += 2;
            continue;
        }
        if ch == '=' && i + 1 < chars.len() && chars[i + 1] == '=' {
            tokens.push(Token::Op("==".to_string()));
            i += 2;
            continue;
        }
        if ch == '!' && i + 1 < chars.len() && chars[i + 1] == '=' {
            tokens.push(Token::Op("!=".to_string()));
            i += 2;
            continue;
        }
        if ch == '!' {
            tokens.push(Token::Not);
            i += 1;
            continue;
        }
        if ch == '>' || ch == '<' {
            if i + 1 < chars.len() && chars[i + 1] == '=' {
                tokens.push(Token::Op(format!("{}=", ch)));
                i += 2;
            } else {
                tokens.push(Token::Op(ch.to_string()));
                i += 1;
            }
            continue;
        }
        if ch == '~' || ch == '=' {
            tokens.push(Token::Op(if ch == '=' { "==" } else { "~" }.to_string()));
            i += 1;
            continue;
        }
        if ch == '"' || ch == '\'' {
            let quote = ch;
            i += 1;
            let mut s = String::new();
            while i < chars.len() && chars[i] != quote {
                s.push(chars[i]);
                i += 1;
            }
            if i >= chars.len() {
                return Err("Unterminated quoted string in filter expression.".to_string());
            }
            i += 1;
            tokens.push(Token::Str(s));
            continue;
        }

        let mut word = String::new();
        while i < chars.len()
            && !chars[i].is_whitespace()
            && !matches!(chars[i], '(' | ')' | '&' | '|' | '=' | '!' | '>' | '<' | '~')
        {
            word.push(chars[i]);
            i += 1;
        }
        let lower = word.to_ascii_lowercase();
        if lower == "and" {
            tokens.push(Token::And);
        } else if lower == "or" {
            tokens.push(Token::Or);
        } else if lower == "not" {
            tokens.push(Token::Not);
        } else if lower == "contains" {
            tokens.push(Token::Op("~".to_string()));
        } else {
            tokens.push(Token::Ident(word));
        }
    }

    Ok(tokens)
}

fn parse_or(tokens: &[Token], pos: &mut usize) -> Result<FilterExpr, String> {
    let mut left = parse_and(tokens, pos)?;
    while *pos < tokens.len() {
        if matches!(tokens[*pos], Token::Or) {
            *pos += 1;
            let right = parse_and(tokens, pos)?;
            left = FilterExpr::Or(Box::new(left), Box::new(right));
        } else {
            break;
        }
    }
    Ok(left)
}

fn parse_and(tokens: &[Token], pos: &mut usize) -> Result<FilterExpr, String> {
    let mut left = parse_not(tokens, pos)?;
    while *pos < tokens.len() {
        if matches!(tokens[*pos], Token::And) {
            *pos += 1;
            let right = parse_not(tokens, pos)?;
            left = FilterExpr::And(Box::new(left), Box::new(right));
        } else {
            break;
        }
    }
    Ok(left)
}

fn parse_not(tokens: &[Token], pos: &mut usize) -> Result<FilterExpr, String> {
    if *pos < tokens.len() && matches!(tokens[*pos], Token::Not) {
        *pos += 1;
        let inner = parse_not(tokens, pos)?;
        return Ok(FilterExpr::Not(Box::new(inner)));
    }
    parse_primary(tokens, pos)
}

fn parse_primary(tokens: &[Token], pos: &mut usize) -> Result<FilterExpr, String> {
    if *pos >= tokens.len() {
        return Err("Unexpected end of filter expression.".to_string());
    }
    match &tokens[*pos] {
        Token::LParen => {
            *pos += 1;
            let inner = parse_or(tokens, pos)?;
            if *pos >= tokens.len() || !matches!(tokens[*pos], Token::RParen) {
                return Err("Missing closing ')' in filter expression.".to_string());
            }
            *pos += 1;
            Ok(inner)
        }
        Token::Ident(field) => {
            let field_name = field.clone();
            if !is_supported_field(&field_name) {
                return Err(format!(
                    "Unknown filter field '{}'. Supported: proto, ip.src, ip.dst, ip.addr, port, port.src, port.dst, tcp.flag, dns.domain, tls.sni, len, malformed, truncated, info.",
                    field_name
                ));
            }
            *pos += 1;
            if *pos >= tokens.len() {
                return Err(format!("Expected operator after '{}'.", field_name));
            }
            let op = match &tokens[*pos] {
                Token::Op(o) => {
                    *pos += 1;
                    o.clone()
                }
                _ => {
                    return Err(format!(
                        "Expected comparison operator (==, !=, ~, >, >=, <, <=) after '{}'.",
                        field_name
                    ))
                }
            };
            if *pos >= tokens.len() {
                return Err(format!("Expected value after '{} {}'.", field_name, op));
            }
            let val = match &tokens[*pos] {
                Token::Ident(v) | Token::Str(v) => {
                    *pos += 1;
                    v.clone()
                }
                _ => return Err(format!("Expected literal value after '{} {}'.", field_name, op)),
            };
            Ok(FilterExpr::Predicate {
                field: field_name,
                op,
                value: val,
            })
        }
        _ => Err("Expected field name or '(' in filter expression.".to_string()),
    }
}

fn is_supported_field(f: &str) -> bool {
    matches!(
        f.to_ascii_lowercase().as_str(),
        "proto"
            | "protocol"
            | "ip.src"
            | "src.ip"
            | "ip.dst"
            | "dst.ip"
            | "ip.addr"
            | "ip"
            | "port"
            | "port.src"
            | "src.port"
            | "port.dst"
            | "dst.port"
            | "tcp.flag"
            | "tcp.flags"
            | "dns.domain"
            | "dns"
            | "tls.sni"
            | "len"
            | "length"
            | "size"
            | "malformed"
            | "truncated"
            | "info"
    )
}
