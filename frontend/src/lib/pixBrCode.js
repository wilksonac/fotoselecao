/**
 * Gerador puro de PIX Copia e Cola (padrão EMVCo / Banco Central do Brasil)
 * com cálculo CRC16-CCITT (polinômio 0x1021, inicial 0xFFFF).
 * Permite gerar cobrança PIX válida para qualquer banco brasileiro usando apenas a Chave PIX.
 */

function tlv(id, value) {
  const str = String(value ?? '');
  const len = String(str.length).padStart(2, '0');
  return `${id}${len}${str}`;
}

function normalizeAscii(text = '', maxLen = 25) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9 .\-]/g, '')
    .trim()
    .slice(0, maxLen)
    .toUpperCase();
}

function crc16Ccitt(payload) {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i += 1) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function generatePixBrCode({
  pixKey,
  merchantName = 'FOTOSELECAO',
  merchantCity = 'SAO PAULO',
  amount = 0,
  txid = 'FOTOSELECAO'
}) {
  const cleanKey = String(pixKey || '').trim();
  if (!cleanKey) return '';

  const safeName = normalizeAscii(merchantName || 'FOTOSELECAO', 25) || 'FOTOSELECAO';
  const safeCity = normalizeAscii(merchantCity || 'BRASIL', 15) || 'BRASIL';
  const safeTxid = String(txid || 'FOTOSELECAO')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 25) || 'FOTOSELECAO';

  const merchantAccountInfo = tlv(
    '26',
    tlv('00', 'br.gov.bcb.pix') + tlv('01', cleanKey)
  );

  const numericAmount = Number(amount);
  const amountField =
    !Number.isNaN(numericAmount) && numericAmount > 0
      ? tlv('54', numericAmount.toFixed(2))
      : '';

  const additionalDataField = tlv('62', tlv('05', safeTxid));

  const payloadWithoutCrc =
    tlv('00', '01') +
    merchantAccountInfo +
    tlv('52', '0000') +
    tlv('53', '986') +
    amountField +
    tlv('58', 'BR') +
    tlv('59', safeName) +
    tlv('60', safeCity) +
    additionalDataField +
    '6304';

  const crc = crc16Ccitt(payloadWithoutCrc);
  return `${payloadWithoutCrc}${crc}`;
}
