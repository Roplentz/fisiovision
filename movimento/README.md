# FisioVision Movimento — protótipo web

Protótipo de visão computacional para academias e clínicas de fisioterapia, em uma única página (`index.html`).

- **Entrada:** câmera ao vivo, vídeo gravado na hora ou vídeo escolhido da galeria.
- **Modo Academia:** agachamento (de lado e de frente), levantamento terra, rosca bíceps, desenvolvimento, remada, flexão de braço.
- **Modo Clínica:** flexão e abdução de ombro, flexão de cotovelo, joelho e quadril, sentar e levantar; testes TUG, apoio unipodal e marcha.
- **Leituras:** repetições, tempo por fase, amplitude, pico de ADM e % da referência AAOS, velocidade angular (°/s) e, com a altura informada, velocidade da barra estimada (m/s) e perda de velocidade na série.
- **Técnica e compensações por repetição** (verde/âmbar/vermelho, nota indicativa 0–100): inclinação do tronco, balanço do tronco, alinhamento na flexão de braço, quadril subindo antes do ombro no terra, valgo do joelho (FPPA, vista frontal), deslocamento lateral do quadril, elevação do ombro, compensação da coxa/braço e controle da fase excêntrica.
- **Simetria:** índice esquerdo × direito no mesmo vídeo (vista frontal) ou comparando com a última sessão do outro lado.
- **Dados da sessão:** carga, série, PSE; dor antes/depois (EVA), meta de amplitude; altura para calibrar metros.
- **Evolução:** gráfico por pessoa, exercício e medida, com histórico comparado à sessão anterior.
- **Prescrição para casa:** link com a prescrição (séries × reps × vezes/semana, orientações); no celular do paciente, o app mostra a adesão da semana e gera um resumo para enviar ao profissional. O link carrega os dados no próprio endereço (#rx=…), sem servidor.
- **Fases de cada repetição:** início, ida (concêntrica ou excêntrica, conforme o exercício), pausa no pico e volta; movimentos incompletos no começo e no fim do vídeo são descartados.
- **Painel ao vivo:** faixa de fases, velocidade agora, lista numerada (ângulo-alvo, tronco vs início, deslocamento do quadril, altura da barra) com os mesmos números desenhados no corpo, linha de referência e trajetória da barra.
- **Repetições:** cartões com nota e um segmento por checagem; ao tocar, mostra os números e as checagens daquela repetição e posiciona o vídeo nela.
- **Gráfico duplo:** deslocamento da barra em cm (com altura informada) ou ângulo, faixa de velocidade (subindo/descendo), pausa no pico destacada, cursor sincronizado e toque para ir ao instante.
- **Correção principal:** a checagem que mais pesa na série, com valor medido e alvo.
- **Vídeo com marcações (9:16):** painel em cima e vídeo com esqueleto embaixo, gravado no próprio navegador (MP4 ou WebM).
- **Análise quadro a quadro:** 30 ou 15 quadros por segundo, independentemente da velocidade do aparelho.
- **Saídas:** PDF, CSV, resumo em texto e vídeo com marcações.

Arquivos: `index.html` (interface), `app.js` (câmera, interface, histórico, PDF), `painel.js` (painel do vídeo exportado), `core.js` (análise pura, testável em Node), `sw.js`, `manifest.webmanifest`, `icons/`.

## Avaliação postural por fotos (`postura.html`)

Aba **Postura**. Quatro fotos — frente, perfil esquerdo, perfil direito e costas — tiradas com **captura guiada por voz** (o app confere corpo inteiro, distância, vista certa e se a pessoa está parada, e dispara sozinho após 3 s) ou enviadas da galeria.

- **Frente/costas:** desnível dos ombros, inclinação lateral da pelve e da cabeça, desvio lateral da cabeça e do tronco, alinhamento dos joelhos (valgo/varo), diferença aparente de comprimento das pernas, deslocamento do quadril sobre os pés, proporção ombros/quadril.
- **Perfis:** cabeça à frente do ombro, ombro à frente do quadril, inclinação do tronco, posição frente–trás da pelve, joelho em hiperextensão/flexo, alinhamento vertical do corpo, com fio de prumo e distâncias em cm (calibradas pela altura).
- **Resultado:** nota postural 0–100 e por região (radar), mapa do corpo clicável com medida, direção, faixa e significado, fotos anotadas sobre grade de 10 cm, tabela completa, plano de ação com exercícios (sugestões para revisão profissional), nota do profissional e data da próxima avaliação.
- **Evolução:** nota ao longo do tempo com a próxima avaliação marcada e comparação item a item com a avaliação anterior. O histórico guarda só as medidas, não as fotos. PDF com fotos anotadas.

Arquivos: `postura.html`, `postura.js` (captura, interface, PDF) e `posturaCore.js` (medidas puras). Engenharia reversa da função "Body Scan Pro" (VAPOR+PAPOR) vista em vídeo; não reproduz as estimativas de gordura e músculo por foto, que não têm base validada.

## Como funciona

MediaPipe Pose Landmarker (`@mediapipe/tasks-vision` 1.2.3, via jsDelivr) roda no navegador; o modelo vem do repositório público do Google. O vídeo não sai do aparelho. O histórico fica no `localStorage` do navegador.

O ângulo é calculado em 2D no plano da imagem (ou, no agachamento de frente, a altura do quadril em % da perna) a partir de três pontos (ex.: quadril–joelho–tornozelo), suavizado e passado a um detector de extremos com histerese, que conta uma repetição a cada ciclo posição inicial → ponto de trabalho → posição inicial com amplitude mínima por exercício.

## Instalar no celular (PWA)

O app é instalável: no Android (Chrome), toque em **Instalar app** no topo da página ou em *⋮ → Instalar app*; no iPhone (Safari), *Compartilhar → Adicionar à Tela de Início*. Depois do primeiro uso com internet, o `sw.js` guarda a página, as bibliotecas e o modelo de pose, e a análise funciona sem conexão.

Arquivos: `manifest.webmanifest`, `sw.js` e `icons/`. Ao mudar o `index.html`, aumente `VERSAO` no `sw.js` para limpar o cache antigo.

## Publicação

O workflow `.github/workflows/pages-movimento.yml` publica **somente esta pasta** no GitHub Pages. Uma vez, em *Settings → Pages → Build and deployment → Source*, escolha **GitHub Actions**. A câmera ao vivo exige https, por isso funciona no endereço do Pages (raiz do site, pois só esta pasta é publicada) e não no arquivo aberto localmente.

## Limites

Protótipo experimental, sem validação clínica. Os relatórios Keraal deste repositório mostram que ângulos 2D de pose podem divergir muito conforme a vista e o exercício: posicione a câmera perpendicular ao plano do movimento. Não substitui goniometria manual nem avaliação profissional.

Endereço: https://roplentz.github.io/fisiovision/
