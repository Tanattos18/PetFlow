/**
 * EAN-13 — o código de barras das embalagens no Brasil (começa com 789/790).
 * Cálculo do dígito verificador e das barras, sem biblioteca externa.
 */

const L_CODES = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const G_CODES = ["0100111", "0110011", "0011011", "0100001", "0011101", "0111001", "0000101", "0010001", "0001001", "0010111"];
const R_CODES = ["1110010", "1100110", "1101100", "1000010", "1011100", "1001110", "1010000", "1000100", "1001000", "1110100"];
/** Paridade (L/G) dos 6 dígitos da esquerda, definida pelo 1º dígito. */
const PARITY = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];

/** Dígito verificador de um EAN-13 a partir dos 12 primeiros dígitos. */
export function ean13CheckDigit(first12: string): number {
  if (!/^\d{12}$/.test(first12)) {
    throw new Error("EAN-13 precisa de 12 dígitos para calcular o verificador");
  }
  let sum = 0;
  for (let index = 0; index < 12; index += 1) {
    sum += Number(first12[index]) * (index % 2 === 0 ? 1 : 3);
  }
  return (10 - (sum % 10)) % 10;
}

/** true se o código tem 13 dígitos e o verificador confere. */
export function isValidEan13(code: string): boolean {
  return /^\d{13}$/.test(code) && ean13CheckDigit(code.slice(0, 12)) === Number(code[12]);
}

/** Completa 12 dígitos com o verificador. */
export function toEan13(first12: string): string {
  return `${first12}${ean13CheckDigit(first12)}`;
}

/**
 * Código interno da loja (faixa "2", reservada para uso interno e que não
 * colide com embalagens de fábrica). `sequence` vira os 11 dígitos do meio.
 */
export function internalEan13(sequence: number): string {
  return toEan13(`2${String(Math.max(0, Math.floor(sequence))).padStart(11, "0").slice(-11)}`);
}

/**
 * Barras do EAN-13 como string de 95 módulos ("1" = barra, "0" = espaço):
 * guarda 101 + 6 dígitos (L/G) + centro 01010 + 6 dígitos (R) + guarda 101.
 */
export function ean13Modules(code: string): string {
  if (!isValidEan13(code)) {
    throw new Error(`EAN-13 inválido: ${code}`);
  }
  const digits = code.split("").map(Number);
  const parity = PARITY[digits[0]];
  let modules = "101";
  for (let index = 1; index <= 6; index += 1) {
    modules += parity[index - 1] === "L" ? L_CODES[digits[index]] : G_CODES[digits[index]];
  }
  modules += "01010";
  for (let index = 7; index <= 12; index += 1) {
    modules += R_CODES[digits[index]];
  }
  return `${modules}101`;
}

/** Lê de volta os 13 dígitos a partir dos módulos (usado nos testes). */
export function decodeEan13Modules(modules: string): string | null {
  if (modules.length !== 95 || !modules.startsWith("101") || !modules.endsWith("101")) return null;
  if (modules.slice(45, 50) !== "01010") return null;
  let parity = "";
  let left = "";
  for (let index = 0; index < 6; index += 1) {
    const chunk = modules.slice(3 + index * 7, 10 + index * 7);
    const l = L_CODES.indexOf(chunk);
    const g = G_CODES.indexOf(chunk);
    if (l >= 0) {
      parity += "L";
      left += l;
    } else if (g >= 0) {
      parity += "G";
      left += g;
    } else {
      return null;
    }
  }
  const first = PARITY.indexOf(parity);
  if (first < 0) return null;
  let right = "";
  for (let index = 0; index < 6; index += 1) {
    const value = R_CODES.indexOf(modules.slice(50 + index * 7, 57 + index * 7));
    if (value < 0) return null;
    right += value;
  }
  const code = `${first}${left}${right}`;
  return isValidEan13(code) ? code : null;
}
