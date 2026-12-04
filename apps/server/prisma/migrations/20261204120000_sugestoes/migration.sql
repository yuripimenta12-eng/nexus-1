-- Ideias e bugs mandados pela comunidade (caixa da staff)
CREATE TABLE "sugestoes" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tipo" VARCHAR(8) NOT NULL,
    "titulo" VARCHAR(80) NOT NULL,
    "texto" VARCHAR(2000) NOT NULL,
    "status" VARCHAR(16) NOT NULL DEFAULT 'nova',
    "resposta" VARCHAR(500),
    "recompensadaEm" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sugestoes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "sugestoes_userId_criadoEm_idx" ON "sugestoes"("userId", "criadoEm");
CREATE INDEX "sugestoes_status_criadoEm_idx" ON "sugestoes"("status", "criadoEm");

ALTER TABLE "sugestoes" ADD CONSTRAINT "sugestoes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
