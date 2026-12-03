# Os 2 sistemas do PetFlow

Desde 03/12/2026 o PetFlow é dividido em dois sistemas independentes.
Este repositório é o **PetFlow Loja**.

| | **PetFlow Loja** (este repositório) | **PetFlow Banho e Tosa** (a projetar) |
|---|---|---|
| Onde roda | Aplicativo instalado no notebook da loja (só acessível nele: `127.0.0.1`) | Celular (cliente e equipe) |
| Para quem | Dona da loja e atendente do caixa | Tutor (agenda pelo celular) e equipe de banho e tosa |
| Faz | Produtos, estoque, entrada de nota, etiquetas, frente de caixa (leitor, nome, Pix), caixa, financeiro, vendas, clientes, catálogo de serviços com preço, cobrança de serviços, planos e assinaturas, relatórios, usuários, faturamento | Agenda, quadro do dia (chegou / em atendimento / pronto), pets, carteira de saúde (vacinas), avisos e lembretes por WhatsApp |
| Dinheiro | **Todo pagamento passa por aqui** (inclusive banho e tosa) | Não cobra; só registra o atendimento |

## Regra da fronteira

- **Preço e cobrança ficam na Loja.** O serviço (ex.: "Banho e Tosa —
  R$ 75,00") é cadastrado em *Serviços* e cobrado na *Frente de caixa*
  pelos botões de serviço, junto com os produtos, na mesma venda.
- **Atendimento fica no Banho e Tosa.** Horário, pet, profissional, status e
  mensagens ao tutor não existem mais na Loja.
- **Cliente é da Loja.** O cadastro de clientes (tutores) continua aqui
  porque vendas e assinaturas dependem dele.

## O que saiu da Loja e onde está o código

Tudo abaixo foi removido em 03/12/2026 e continua no Git, na tag
**`v1-completo-antes-da-separacao`**, para ser reaproveitado no sistema de
Banho e Tosa:

| Saiu | Código na tag |
|---|---|
| Agenda e quadro do dia | `apps/api/src/appointments`, `apps/web/src/app/agenda` |
| Pets | `apps/api/src/pets`, `apps/web/src/app/pets` |
| Carteira de saúde | `apps/api/src/pet-health`, `apps/web/src/app/saude` |
| WhatsApp (API, fila, webhook, telas) | `apps/api/src/whatsapp`, `apps/worker`, `packages/whatsapp`, `apps/web/src/app/whatsapp` |
| PDV antigo (cobrava agendamento) | `apps/web/src/app/pdv` |
| Dashboard antigo e `GET /api/reports/summary` | `apps/web/src/app/dashboard` (substituído pelo painel da página inicial) |

Para ver ou copiar esse código:

```bash
git checkout v1-completo-antes-da-separacao
```

Banco: a migration `20261203150000_separacao_banho_tosa_whatsapp` apaga
as tabelas `Pet`, `Appointment`, `PetHealthRecord` e `WhatsApp*` e a coluna
`SaleItem.appointmentId`. **Em uma instalação com dados reais, faça backup
antes de aplicar.**

## Integração futura (quando o Banho e Tosa existir)

A ligação mais simples, sem acoplar os bancos:

1. O Banho e Tosa marca o atendimento como "pronto".
2. A atendente cobra o serviço na Frente de caixa da Loja (botão do serviço).

Se depois for preciso automatizar (ex.: o serviço já aparecer no caixa
quando o pet fica pronto), a Loja ganha um endpoint para receber "serviço a
cobrar". Isso só deve ser feito quando o outro sistema estiver definido.
