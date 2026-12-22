-- Cada prêmio real passa a ter a sua data de liberação (vazia = já pode sair)
ALTER TABLE "premios_roleta" ADD COLUMN "liberadoEm" TIMESTAMP(3);

-- Os giftcards que já estavam na roleta continuam só a partir de 26/12, 0h de Brasília
UPDATE "premios_roleta" SET "liberadoEm" = '2026-12-26 03:00:00';

-- Novo: Spotify Premium 3 meses, 30% de chance (300 em 1000), 1 unidade, liberado desde já
INSERT INTO "premios_roleta" ("id", "nome", "chancePorMil") VALUES ('giftcard-spotify-3m-1', 'Giftcard Spotify Premium 3 meses', 300);
