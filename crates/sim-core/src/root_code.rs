//! 根代码：把一只龟的全部基因压缩成一串可离线交换的文本。
//!
//! 文本格式：`TS1-XXXXX-XXXXX-XXXXX-XXXXX`（Crockford Base32，共 27 个字符）。
//! 载荷 12 字节：version(1) + speciesHash(2) + seed(8) + crc8(1)。

use std::fmt;

const ALPHABET: &[u8; 32] = b"0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const PAYLOAD_LEN: usize = 12;
const CHAR_COUNT: usize = 20;
const GROUP_LEN: usize = 5;

/// 一只龟的可交换根代码。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RootCode {
    pub version: u8,
    pub species_hash: u16,
    pub seed: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RootCodeError {
    InvalidLength,
    InvalidPrefix,
    InvalidChar(char),
    InvalidPadding,
    UnsupportedVersion(u8),
    ChecksumMismatch,
}

impl fmt::Display for RootCodeError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InvalidLength => write!(f, "根代码长度不正确"),
            Self::InvalidPrefix => write!(f, "根代码前缀不正确"),
            Self::InvalidChar(c) => write!(f, "根代码含非法字符: {c}"),
            Self::InvalidPadding => write!(f, "根代码填充位不合法"),
            Self::UnsupportedVersion(v) => write!(f, "不支持的根代码版本: {v}"),
            Self::ChecksumMismatch => write!(f, "根代码校验失败"),
        }
    }
}

impl std::error::Error for RootCodeError {}

impl RootCode {
    pub const CURRENT_VERSION: u8 = 1;

    /// 由物种代码与种子构造根代码。物种代码建议使用稳定的英文 slug。
    pub fn new(species: &str, seed: u64) -> Self {
        Self {
            version: Self::CURRENT_VERSION,
            species_hash: fnv1a16(species),
            seed,
        }
    }

    /// 12 字节载荷（含校验位）。
    pub fn payload(&self) -> [u8; PAYLOAD_LEN] {
        let mut bytes = [0u8; PAYLOAD_LEN];
        bytes[0] = self.version;
        bytes[1..3].copy_from_slice(&self.species_hash.to_be_bytes());
        bytes[3..11].copy_from_slice(&self.seed.to_be_bytes());
        bytes[11] = crc8(&bytes[..11]);
        bytes
    }

    /// 输出带分组的人类可读代码。
    pub fn encode(&self) -> String {
        let mut value: u128 = 0;
        for byte in self.payload() {
            value = (value << 8) | byte as u128;
        }
        // 96 bit 载荷 + 4 bit 填充 = 100 bit = 20 个 Base32 字符
        value <<= 4;

        let mut chars = [0u8; CHAR_COUNT];
        for slot in chars.iter_mut().rev() {
            *slot = ALPHABET[(value & 0x1F) as usize];
            value >>= 5;
        }

        let text = String::from_utf8_lossy(&chars).into_owned();
        format!(
            "TS{}-{}-{}-{}-{}",
            self.version,
            &text[0..GROUP_LEN],
            &text[5..10],
            &text[10..15],
            &text[15..20]
        )
    }

    /// 解析并校验根代码（大小写、空格、连字符容错）。
    pub fn parse(input: &str) -> Result<Self, RootCodeError> {
        let normalized: String = input
            .chars()
            .filter(|c| !c.is_whitespace() && *c != '-')
            .map(|c| c.to_ascii_uppercase())
            .collect();

        let mut chars = normalized.chars();
        if chars.next() != Some('T') || chars.next() != Some('S') {
            return Err(RootCodeError::InvalidPrefix);
        }
        let version_char = chars.next().ok_or(RootCodeError::InvalidLength)?;
        let version = version_char
            .to_digit(10)
            .ok_or(RootCodeError::InvalidPrefix)? as u8;

        let body: String = chars.collect();
        if body.chars().count() != CHAR_COUNT {
            return Err(RootCodeError::InvalidLength);
        }

        let mut value: u128 = 0;
        for c in body.chars() {
            value = (value << 5) | decode_char(c)? as u128;
        }
        if value & 0xF != 0 {
            return Err(RootCodeError::InvalidPadding);
        }

        let mut payload = value >> 4;
        let mut bytes = [0u8; PAYLOAD_LEN];
        for slot in bytes.iter_mut().rev() {
            *slot = (payload & 0xFF) as u8;
            payload >>= 8;
        }

        if bytes[0] != version || bytes[0] != Self::CURRENT_VERSION {
            return Err(RootCodeError::UnsupportedVersion(bytes[0]));
        }
        if crc8(&bytes[..11]) != bytes[11] {
            return Err(RootCodeError::ChecksumMismatch);
        }

        Ok(Self {
            version,
            species_hash: u16::from_be_bytes([bytes[1], bytes[2]]),
            seed: u64::from_be_bytes(bytes[3..11].try_into().expect("8 字节种子")),
        })
    }
}

fn decode_char(c: char) -> Result<u8, RootCodeError> {
    // Crockford Base32 的常见误读容错
    let normalized = match c {
        'I' | 'L' => '1',
        'O' => '0',
        other => other,
    };
    ALPHABET
        .iter()
        .position(|&a| a as char == normalized)
        .map(|index| index as u8)
        .ok_or(RootCodeError::InvalidChar(c))
}

fn fnv1a16(text: &str) -> u16 {
    let mut hash: u32 = 0x811C_9DC5;
    for byte in text.bytes() {
        hash ^= byte as u32;
        hash = hash.wrapping_mul(0x0100_0193);
    }
    ((hash >> 16) ^ (hash & 0xFFFF)) as u16
}

fn crc8(data: &[u8]) -> u8 {
    let mut crc = 0u8;
    for &byte in data {
        crc ^= byte;
        for _ in 0..8 {
            crc = if crc & 0x80 != 0 {
                (crc << 1) ^ 0x07
            } else {
                crc << 1
            };
        }
    }
    crc
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn format_is_stable() {
        let code = RootCode::new("mauremys_reevesii", 20261126).encode();
        assert!(code.starts_with("TS1-"));
        assert_eq!(code.len(), 27);
        assert_eq!(code.matches('-').count(), 4);
    }

    #[test]
    fn tampering_is_rejected() {
        let code = RootCode::new("trachemys_scripta", 7).encode();
        let (head, last) = code.split_at(code.len() - 1);
        let mut rejected = 0;

        for candidate in ALPHABET.iter().map(|&b| b as char) {
            if candidate == last.chars().next().expect("末位字符") {
                continue;
            }
            let mut tampered = String::from(head);
            tampered.push(candidate);
            if RootCode::parse(&tampered).is_err() {
                rejected += 1;
            }
        }

        // 31 个候选中最多 1 个可能撞出合法载荷，其余必须全部拒绝
        assert!(rejected >= 29, "仅拒绝了 {rejected} 个篡改样本");
    }
}
