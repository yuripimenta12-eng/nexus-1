-- CreateTable
CREATE TABLE "premios_roleta" (
    "id" TEXT NOT NULL,
    "nome" VARCHAR(60) NOT NULL,
    "chancePorMil" INTEGER NOT NULL,
    "ganhadorId" TEXT,
    "ganhoEm" TIMESTAMP(3),
    "entregueEm" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "premios_roleta_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "premios_roleta_ganhadorId_idx" ON "premios_roleta"("ganhadorId");

-- Estoque inicial: 1 giftcard Shopee de R$ 100, chance de 0,9% (9 em 1000)
INSERT INTO "premios_roleta" ("id", "nome", "chancePorMil") VALUES ('giftcard-shopee-100-1', 'Giftcard Shopee R$ 100', 9);
