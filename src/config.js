"use strict";
/* Banco padrao (o do Carlos) e chave PUBLICA (anon); conexao.js escolhe o banco do aparelho: link, guardado ou este. */
const NUVEM = conexaoNaPartida({ url: "https://nuwspqbuemkwinrfwqri.supabase.co", chave: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im51d3NwcWJ1ZW1rd2lucmZ3cXJpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4MTI5MTcsImV4cCI6MjExMTM4ODkxN30.GyPGE-08GCWXyU_Tho32nS_kdpGAg8v4WH22lT-ROJQ" }, globalThis.localStorage, globalThis.location, globalThis.history);
