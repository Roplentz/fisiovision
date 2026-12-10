# FisioVision Movimento — protótipo web

Protótipo de visão computacional para academias e clínicas de fisioterapia, em uma única página (`index.html`).

- **Entrada:** câmera ao vivo, vídeo gravado na hora ou vídeo escolhido da galeria.
- **Modo Academia:** agachamento, levantamento terra, rosca bíceps, desenvolvimento, remada, flexão de braço.
- **Modo Clínica:** flexão e abdução de ombro, flexão de cotovelo, joelho e quadril, teste de sentar e levantar.
- **Leituras:** contagem de repetições, duração de cada fase, amplitude por repetição, pico de ADM e % da referência AAOS, variação de ritmo.
- **Saídas:** gráfico de ângulo, tabela por repetição, histórico local com comparação, PDF e CSV.

## Como funciona

MediaPipe Pose Landmarker (`@mediapipe/tasks-vision` 1.2.3, via jsDelivr) roda no navegador; o modelo vem do repositório público do Google. O vídeo não sai do aparelho. O histórico fica no `localStorage` do navegador.

O ângulo é calculado em 2D no plano da imagem a partir de três pontos (ex.: quadril–joelho–tornozelo), suavizado e passado a um detector de extremos com histerese, que conta uma repetição a cada ciclo posição inicial → ponto de trabalho → posição inicial com amplitude mínima por exercício.

## Instalar no celular (PWA)

O app é instalável: no Android (Chrome), toque em **Instalar app** no topo da página ou em *⋮ → Instalar app*; no iPhone (Safari), *Compartilhar → Adicionar à Tela de Início*. Depois do primeiro uso com internet, o `sw.js` guarda a página, as bibliotecas e o modelo de pose, e a análise funciona sem conexão.

Arquivos: `manifest.webmanifest`, `sw.js` e `icons/`. Ao mudar o `index.html`, aumente `VERSAO` no `sw.js` para limpar o cache antigo.

## Publicação

O workflow `.github/workflows/pages-movimento.yml` publica **somente esta pasta** no GitHub Pages. Uma vez, em *Settings → Pages → Build and deployment → Source*, escolha **GitHub Actions**. A câmera ao vivo exige https, por isso funciona no endereço do Pages (raiz do site, pois só esta pasta é publicada) e não no arquivo aberto localmente.

## Limites

Protótipo experimental, sem validação clínica. Os relatórios Keraal deste repositório mostram que ângulos 2D de pose podem divergir muito conforme a vista e o exercício: posicione a câmera perpendicular ao plano do movimento. Não substitui goniometria manual nem avaliação profissional.

Endereço: https://roplentz.github.io/fisiovision/
