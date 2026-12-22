-- Entrega do prêmio pelo painel: o dono grava o código e o ganhador abre a caixa no Nexus
ALTER TABLE "premios_roleta" ADD COLUMN "codigo" VARCHAR(120);
ALTER TABLE "premios_roleta" ADD COLUMN "abertoEm" TIMESTAMP(3);
