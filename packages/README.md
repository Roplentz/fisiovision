# Bibliotecas de movimento do FisioVision

Fonte única do motor de movimento do ecossistema FisioHub.

| Pacote | Import | Conteúdo |
| --- | --- | --- |
| `motion-core` | `@fisiohub/fisiovision-engine/motion-core` | Adaptador MediaPipe, geometria, biomecânica do agachamento, qualidade e protocolos |
| `fmip-core` | `@fisiohub/fisiovision-engine/fmip-core` | Avaliação de agachamento v1, prontidão de captura, confiança das métricas, longitudinal |

Os produtos instalam o FisioVision como dependência do GitHub, numa tag fixa:

```json
"@fisiohub/fisiovision-engine": "github:Roplentz/fisiovision#v0.19.0"
```

Os pacotes exportam o código TypeScript; quem consome precisa de um bundler que compile TS (Vite já faz isso).
Vieram do `pilatesvision/packages` em dez/2026. O app de anatomia (`apps/anatomy`) veio do repositório `fisioanatomy-ai`.
