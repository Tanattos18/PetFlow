import { describe, expect, it } from "vitest";
import {
  decodeEan13Modules,
  ean13CheckDigit,
  ean13Modules,
  internalEan13,
  isValidEan13,
  toEan13,
} from "../packages/shared/src/barcode";

describe("EAN-13", () => {
  it("calcula o dígito verificador de códigos reais conhecidos", () => {
    expect(ean13CheckDigit("400638133393")).toBe(1); // 4006381333931
    expect(ean13CheckDigit("590123412345")).toBe(7); // 5901234123457
    expect(isValidEan13("4006381333931")).toBe(true);
    expect(isValidEan13("4006381333932")).toBe(false);
    expect(isValidEan13("78910000000001")).toBe(false);
  });

  it("gera 95 módulos com guardas e centro no lugar certo", () => {
    const modules = ean13Modules("5901234123457");
    expect(modules).toHaveLength(95);
    expect(modules.slice(0, 3)).toBe("101");
    expect(modules.slice(45, 50)).toBe("01010");
    expect(modules.slice(92)).toBe("101");
    // Cada dígito ocupa 7 módulos com exatamente 2 barras e 2 espaços.
    for (let index = 0; index < 12; index += 1) {
      const start = index < 6 ? 3 + index * 7 : 50 + (index - 6) * 7;
      const chunk = modules.slice(start, start + 7);
      const runs = chunk.match(/(0+|1+)/g) ?? [];
      expect(runs).toHaveLength(4);
    }
  });

  it("tabelas obedecem ao padrão: R = inverso de L, G = R espelhado", () => {
    // Usa o próprio codificador para extrair L/G/R de cada dígito.
    for (let digit = 0; digit <= 9; digit += 1) {
      // 1º dígito 0 → lado esquerdo todo em L. O dígito testado fica no 2º
      // caractere (1º do lado esquerdo) e no 8º (1º do lado direito).
      const code = toEan13(`0${digit}00000${digit}0000`);
      const modules = ean13Modules(code);
      const l = modules.slice(3, 10);
      const r = modules.slice(50, 57);
      const inverted = l.replace(/[01]/g, (bit) => (bit === "0" ? "1" : "0"));
      expect(r).toBe(inverted);
      // 1º dígito 1 → paridade LLGLGG: o 3º dígito do lado esquerdo usa G.
      const withG = ean13Modules(toEan13(`100${digit}00000000`));
      expect(withG.slice(17, 24)).toBe([...r].reverse().join(""));
    }
  });

  it("decodifica de volta o que codificou", () => {
    for (const code of ["4006381333931", "5901234123457", "7891000315507", internalEan13(42)]) {
      if (!isValidEan13(code)) continue;
      expect(decodeEan13Modules(ean13Modules(code))).toBe(code);
    }
  });

  it("código interno usa a faixa 2 e é válido", () => {
    const code = internalEan13(123);
    expect(code).toMatch(/^2\d{12}$/);
    expect(code.slice(0, 12)).toBe("200000000123");
    expect(isValidEan13(code)).toBe(true);
  });
});
