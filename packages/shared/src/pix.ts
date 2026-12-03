/**
 * Pix "copia e cola" (BR Code estático do Banco Central, padrão EMV), sem
 * biblioteca externa. O mesmo texto vira o QR Code que o cliente lê no app
 * do banco, já com o valor da venda.
 */

export interface PixInput {
  /** Chave Pix: aleatória, e-mail, telefone (+55...), CPF ou CNPJ. */
  key: string;
  /** Nome do recebedor (até 25 caracteres no código). */
  name: string;
  /** Cidade do recebedor (até 15 caracteres no código). */
  city: string;
  /** Valor em reais; ausente = o cliente digita no app. */
  amount?: number;
  /** Identificador da cobrança (até 25 letras/números); padrão "***". */
  txid?: string;
}

function field(id: string, value: string): string {
  return `${id}${String(value.length).padStart(2, "0")}${value}`;
}

/** Sem acento, maiúsculo e só caracteres aceitos pelos bancos. */
function clean(value: string, max: number): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^A-Za-z0-9 ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase()
    .slice(0, max);
}

/** CRC16-CCITT (polinômio 0x1021, início 0xFFFF), exigido no fim do código. */
export function crc16(payload: string): string {
  let crc = 0xffff;
  for (let index = 0; index < payload.length; index += 1) {
    crc ^= payload.charCodeAt(index) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export function pixPayload({ key, name, city, amount, txid }: PixInput): string {
  const trimmedKey = key.trim();
  if (!trimmedKey) throw new Error("Chave Pix vazia");
  const merchantName = clean(name, 25);
  const merchantCity = clean(city, 15);
  if (!merchantName || !merchantCity) throw new Error("Nome e cidade do recebedor são obrigatórios no Pix");
  if (amount !== undefined && !(amount > 0)) throw new Error("Valor do Pix precisa ser maior que zero");
  const reference = (txid ?? "").replace(/[^A-Za-z0-9]/g, "").slice(0, 25) || "***";

  const payload =
    field("00", "01") +
    field("26", field("00", "br.gov.bcb.pix") + field("01", trimmedKey)) +
    field("52", "0000") +
    field("53", "986") +
    (amount !== undefined ? field("54", amount.toFixed(2)) : "") +
    field("58", "BR") +
    field("59", merchantName) +
    field("60", merchantCity) +
    field("62", field("05", reference)) +
    "6304";
  return payload + crc16(payload);
}
