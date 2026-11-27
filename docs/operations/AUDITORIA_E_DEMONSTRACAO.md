# Auditoria das etapas e roteiro de demonstração — PetFlow

Data: 27/11/2026 · Branch: `etapa-10-atendimento-saude`

## Resultado

**As 10 etapas estão funcionando e prontas para demonstração.**

| Verificação | Resultado |
|---|---|
| Testes automáticos (PostgreSQL real) | **419/419** aprovados, 22 arquivos |
| Lint, checagem de tipos, build | OK |
| Rotas da API (empresa de demonstração) | 37/37 respondendo 200 |
| Telas do painel abertas uma a uma | **39/39** sem erro, mais frente de caixa e entrada pelo leitor testadas com venda e entrada reais |
| Worker da fila do WhatsApp | rodando (provedor `mock`) |

## Validação por etapa

| Etapa | O que foi conferido | Testes | Telas |
|---|---|---|---|
| 0 — Fundação | build de shared, whatsapp, api, web e worker | `health` 2 | — |
| 1 — Acesso e multiempresa | login, sessão, perfis, isolamento entre empresas, cadastro e redefinição de senha | `auth` 11, `users` 10, `register` 6, `password-reset` 7 | `/login`, `/cadastro`, `/redefinir-senha`, `/usuarios` |
| 2 — Produtos e estoque | 32 produtos, 125 movimentos, 3 alertas de estoque baixo | `products` 19, `catalog` 14, `stock` 20 | `/produtos` (lista, detalhe, novo, editar), `/categorias`, `/fornecedores` |
| 3 — Vendas e PDV | 45 vendas, comprovante, cancelamento | `sales` 32 | `/pdv`, `/vendas`, `/vendas/[id]` |
| 4 — Caixa e financeiro | caixa do dia aberto, 8 sessões, 74 movimentos, resumo | `cash` 37 | `/caixa`, `/caixa/movimentos`, `/caixa/sessoes`, `/caixa/fechar`, `/financeiro` |
| 5 — Clientes, pets, serviços | 24 clientes, 26 pets, 8 serviços | `clients` 20, `pets` 12, `services` 13 | `/clientes`, `/clientes/[id]`, `/pets`, `/servicos` |
| 6 — WhatsApp | config, 6 templates, 14 consentimentos, 12 mensagens | `whatsapp` 61 | `/whatsapp`, `/whatsapp/templates`, `/whatsapp/mensagens` (+ detalhe) |
| 7 — Dashboard e relatórios | resumo, vendas, estoque, caixa, clientes, WhatsApp | `reports` 41 | `/dashboard`, `/relatorios` |
| 8 — Agendamentos | agenda do dia, conflito de horário, lembrete | `appointments` 45 | `/agenda`, `/agenda/novo`, `/agenda/[id]` (+ editar) |
| 9 — Assinaturas e billing | 4 planos, 8 assinaturas, plano da empresa | `subscriptions` 18, `billing` 12 | `/planos`, `/assinaturas` (+ nova, detalhe), `/faturamento` |
| 10 — Atendimento e saúde | quadro com 6 atendimentos (1 pago), equipe, 41 doses a vencer em 30 dias (12 atrasadas) | `etapa10` 24 | `/agenda/quadro`, `/pdv?agendamento=`, `/pets/[id]`, `/saude` |

## Problemas encontrados e corrigidos na auditoria

1. **API não lia o `.env` da raiz.** A documentação manda criar só um
   `.env` na raiz, mas a API e os scripts (`bootstrap:admin`,
   `db:seed:demo`) procuravam o arquivo em `apps/api`. Quem seguisse o
   README não conseguia subir a API. Corrigido com
   `apps/api/src/config/load-env.ts` (mesmo comportamento do worker).
2. **Banco de teste com nome fixo `petflow_test`.** Os testes apagam
   esse banco; nesta máquina ele pertencia a outro sistema. Agora o
   nome é `<banco do .env>_test`, e o guia de desenvolvimento avisa.
3. **Seed com template de lembrete errado.** O lembrete de agendamento
   apontava para um template de 2 variáveis (o sistema exige 3), então
   nenhum lembrete era gerado na demonstração. Corrigido.
4. **Rodapé "módulos de negócio em desenvolvimento"** — trocado por
   "gestão para pet shops".

## Como rodar no Windows (arquivos .bat na raiz)

| Arquivo | O que faz |
|---|---|
| `preparar-demonstracao.bat` | **Apaga** o banco do `.env` e carrega a Mundo Pet com datas de hoje; liga a entrada automática (`DEMO_AUTOLOGIN_ENABLED=true`). Pede para digitar SIM. |
| `iniciar-petflow.bat` | Atualiza o banco, abre API, worker e painel e abre o navegador **já logado** como administrador. |
| `parar-petflow.bat` | Fecha tudo. |

## Antes da demonstração (checklist)

- [ ] **No dia**, rodar `parar-petflow.bat`, depois
      `preparar-demonstracao.bat` (o quadro de "hoje" só fica cheio no
      dia em que os dados são carregados) e por fim `iniciar-petflow.bat`.
      Não crie uma segunda empresa com os mesmos e-mails: o login recusa
      e-mail repetido em duas empresas.
- [ ] **A demonstração não usa nenhum dado da cliente**: tudo é da loja
      fictícia "Mundo Pet".
- [ ] **Imprimir as etiquetas** dos produtos de exemplo em `/etiquetas`
      ("1 de cada" → Imprimir, folha A4 comum) e recortar. Os produtos de
      exemplo têm EAN-13 da faixa interna da loja (`2000000010014` a
      `2000000010328`), que qualquer leitor lê e que não coincide com
      embalagens reais. Teste o leitor nessas etiquetas antes da reunião.
- [ ] Se a cliente passar um produto real dela, o sistema abre o
      **cadastro rápido** (nome, preço, unidades) e a venda segue — bom
      momento para mostrar que o cadastro da loja dela é rápido.
- [ ] Combinar com o cliente que o **WhatsApp está em modo simulado**
      (`WHATSAPP_PROVIDER=mock`): as mensagens aparecem na fila e no
      histórico, mas não chegam a um celular. Envio real exige conta
      Meta, número aprovado e URL pública.
- [ ] Janela do navegador larga (o quadro tem 5 colunas).

Contas (dados fictícios de demonstração):

| Perfil | E-mail | Senha |
|---|---|---|
| Administrador | `admin@mundopet.test` | `SenhaForte123!` |
| Atendente | `atendente@mundopet.test` | `SenhaForte123!` |
| Tosadora | `tosadora@mundopet.test` | `SenhaForte123!` |

## Roteiro de demonstração (~30 min)

Conte uma história: **um dia no pet shop Mundo Pet.**

0. **Frente de caixa com leitor (5 min) — abre a demonstração** —
   `/frente-de-caixa` (tela cheia). Passe 2–3 produtos no leitor: o item
   aparece com preço, ler de novo soma a quantidade, `3*código` lança 3
   (use as etiquetas impressas em `/etiquetas`).
   Passe um código desconhecido para mostrar o cadastro rápido. F3,
   valor recebido → troco calculado; F2 finaliza e mostra o troco.
   Depois `/estoque/entrada`: passe os produtos de uma "nota", informe o
   número da NF e confirme — saldo antes e depois na tela.

1. **Entrada e segurança (2 min)** — login como administrador. Mostre a
   home com os módulos. Em `/usuarios`, os três perfis: o administrador
   faz tudo, a equipe opera o dia a dia. Cada pet shop só vê os
   próprios dados.
2. **Abertura do dia (2 min)** — `/caixa`: caixa aberto com troco
   inicial e movimentos. Explique que venda só é registrada com o caixa
   aberto.
3. **Quadro de banho e tosa (5 min) — ponto alto** — `/agenda/quadro`.
   - Kiko em "A chegar" com o alerta "muito agitado": clique
     **Registrar chegada**.
   - Rex "Em atendimento" (alerta "morde"): **Marcar como pronto** e
     mostre em `/whatsapp/mensagens` o aviso "pet pronto" na fila.
   - Filtre por profissional (Carla / Ana).
4. **Cobrança (4 min)** — no card do Toby (pronto), **Cobrar**: o PDV
   abre com o serviço e o tutor. Acrescente um produto (aba Produtos,
   ex.: shampoo), dê desconto, finalize em Pix e imprima o
   comprovante. Volte ao quadro: Toby aparece como pago. Tente cobrar
   de novo para mostrar o bloqueio.
5. **Agendar (3 min)** — `/agenda/novo`: escolha o pet com alerta (o
   aviso aparece no formulário), o profissional e um horário ocupado
   pelo mesmo profissional para mostrar a recusa; depois com outro
   profissional, aceito.
6. **Ficha e saúde do pet (4 min)** — `/pets/[id]` do Rex: porte,
   microchip, alertas, carteira de vacinas com "atrasada / vence em".
   Registre uma vacina com o atalho "+1 ano". Depois `/saude`: doses
   atrasadas e a vencer com botão **Abrir WhatsApp** — "isso aqui traz
   cliente de volta".
7. **Clientes e WhatsApp (3 min)** — `/clientes/[id]`: pets, histórico e
   consentimento do WhatsApp (LGPD). `/whatsapp`: templates aprovados e
   os três avisos automáticos (lembrete de agendamento, pet pronto,
   vacina).
8. **Estoque (2 min)** — `/produtos` com alerta de estoque baixo;
   detalhe de um produto com histórico de entradas e saídas.
9. **Assinaturas (2 min)** — `/planos` e `/assinaturas`: "Banho
   Mensal Ilimitado", renovação pelo caixa.
10. **Resultados (3 min)** — `/dashboard` e `/relatorios` (exportação
    CSV). Feche em `/caixa/fechar`: o sistema calcula o esperado e a
    diferença.

Perguntas que costumam surgir: emite nota fiscal? (ainda não), aceita
cartão/Pix integrado? (registra a forma de pagamento; sem
maquininha/Pix integrado), funciona no celular? (navegador sim; sem
app), e os dados ficam onde? (servidor próprio / nuvem a definir).

## Melhorias recomendadas (por prioridade)

### Leitor de código de barras e caixa (pesquisa GitHub, 27/11/2026)

Referências: Open Source POS, PDV Completo (NFC-e/SAT/TEF), ERP Padaria
(FastAPI + React, ESC/POS), KiranaOS (offline-first), Comanda Fácil
(leitor pela câmera).

1. **Importar o XML da NF-e do fornecedor** — cadastra os produtos que
   faltam (código de barras, nome, custo) e dá entrada no estoque de uma
   vez. Economiza horas no recebimento de mercadoria.
2. **Pagamento misto** (parte em dinheiro, parte no Pix/cartão) na mesma
   venda.
3. ~~Etiquetas com código de barras~~ — entregue: `/etiquetas` (EAN-13,
   folha A4, "Gerar código" interno para produto sem código).
4. **Ração a granel / balança**: código de balança (EAN-13 começando com
   2, com peso ou preço embutido) lido direto no caixa.
5. **Cupom em impressora térmica 80 mm** (ESC/POS) e abertura da gaveta
   de dinheiro.
6. **Inventário pelo leitor** (balanço): contar a loja passando os
   produtos e ajustar as diferenças de uma vez.
7. **Validade e lote** de ração e medicamentos, com alerta de vencimento.
8. **Senha do gerente** para cancelar item/venda ou dar desconto acima de
   um limite.
9. **Leitor pela câmera do celular** (sem leitor USB).
10. **Fiado/crediário** com limite por cliente e cobrança pelo WhatsApp.
11. **Kits/combos** (ex.: kit filhote) e **curva ABC / produtos parados**.
12. **Modo offline**: continuar vendendo sem internet e sincronizar depois.

### Antes de vender (essenciais)

1. **Nota fiscal (NFC-e / NF-e / NFS-e)** — exigência comum de pet shop
   no Brasil; hoje não existe.
2. **Publicação em produção** — servidor, domínio com HTTPS, backups
   automáticos do banco, CI (testes a cada mudança). Hoje roda só local.
3. **Segurança de produção** — `.env.example` vem com
   `PASSWORD_RESET_ENABLED=true` e `REGISTRATION_ENABLED=true`:
   redefinição de senha sem e-mail e cadastro aberto sem verificação não
   podem ir para produção assim. Implementar redefinição por e-mail com
   token e verificação de e-mail no cadastro.
4. **WhatsApp real** — conta Meta, número verificado, templates
   aprovados pela Meta e webhook com URL pública.
5. **Cobrança do SaaS** — o plano da empresa é só registro: falta
   bloquear/limitar quem não paga e cobrar automaticamente (Pix/cartão).

### Valor para o cliente (próximas etapas)

6. **Menu lateral fixo** — hoje a navegação é pela home e botões
   "Início"; um menu economiza cliques no balcão.
7. **Vários serviços no mesmo agendamento** (banho + hidratação + unha
   com soma de tempo e preço).
8. **Agendamento online pelo tutor** (link público com horários livres).
9. **Pacotes e fidelidade** (ex.: 4 banhos/mês, 10º banho grátis).
10. **Pix integrado** (QR Code com baixa automática) e maquininha.
11. **Hotel e creche** (entrada/saída, diárias, ocupação).
12. **Validade e lote de produtos** com alerta de vencimento.
13. **Foto do pet e histórico de peso** na ficha.
14. **Táxi dog** (busca e entrega com taxa).
15. **Dashboard com o dia de atendimento** (pets no quadro, doses a
    vencer) e agenda em visão semanal.
16. **Comissão por profissional** (a base — profissional por
    atendimento — já existe).

### Técnicas

17. Quadro limitado à largura da página (`max-w-5xl`); dar largura total
    à tela do quadro.
18. Testes de interface (ponta a ponta no navegador) para os fluxos de
    venda e quadro — hoje os testes cobrem a API.
19. Validação dos dígitos de CPF/CNPJ.
