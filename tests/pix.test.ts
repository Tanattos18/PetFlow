import { describe, expect, it } from "vitest";
import { crc16, pixPayload } from "@petflow/shared";

describe("Pix copia e cola (BR Code)", () => {
  it("CRC16-CCITT confere com o valor de referência", () => {
    expect(crc16("123456789")).toBe("29B1");
  });

  it("confere com o exemplo do manual do Banco Central", () => {
    const example =
      "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***6304";
    expect(crc16(example)).toBe("1D3D");
  });

  it("monta o código com chave, valor, nome e cidade sem acento", () => {
    const payload = pixPayload({
      key: "123e4567-e12b-12d1-a456-426655440000",
      name: "João da Silva Ração & Cia",
      city: "São Paulo",
      amount: 349.7,
      txid: "PF-KETT XWTR",
    });
    expect(payload).toContain("0014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-426655440000");
    expect(payload).toContain("5406349.70");
    expect(payload).toContain("5923JOAO DA SILVA RACAO CIA");
    expect(payload).toContain("6009SAO PAULO");
    expect(payload).toContain("62140510PFKETTXWTR");
    expect(payload.slice(-4)).toBe(crc16(payload.slice(0, -4)));
  });

  it("sem valor, o cliente digita no app; rejeita chave vazia e valor zero", () => {
    expect(pixPayload({ key: "a@b.com", name: "Loja", city: "Recife" })).not.toContain("5406");
    expect(() => pixPayload({ key: " ", name: "Loja", city: "Recife" })).toThrow();
    expect(() => pixPayload({ key: "a@b.com", name: "Loja", city: "Recife", amount: 0 })).toThrow();
  });
});
