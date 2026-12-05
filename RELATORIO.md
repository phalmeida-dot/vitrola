# Vitrola — relatório

## Sem anúncio na primeira faixa

O áudio direto não cai mais sozinho no iframe do YouTube. Se todas as instâncias falham, a música para e aparece um aviso. O player do YouTube só abre se você tocar nesse aviso. “Mostrar vídeo” pede o arquivo de vídeo da instância, num elemento `<video>`, e não o embed de youtube.com. Ao abrir o app, a lista de instâncias é checada (api.invidious.io mais uma lista embutida) e a faixa atual é resolvida antes do primeiro toque.

Numa partida fria de teste, com a instância respondendo, a primeira música saiu de `<audio>` e nenhum iframe foi criado, nem o script `iframe_api`. Quando todas as instâncias recusaram, também não houve iframe; só o botão manual. Neste datacenter a instância real às vezes não manda o cabeçalho CORS, e o arquivo de áudio dela chegou a responder 403. Nesse caso não há anúncio, e também não há som, até uma instância entregar o arquivo. Anúncio ainda pode aparecer se você escolher o player do YouTube ou abrir o site do YouTube. Um service worker antigo, com o código do iframe, é descartado pelo cache `vitrola-v4`; a página recarrega quando a versão nova assume.

## Som com a tela apagada

O motor principal agora é um único `<audio>` na página, fora das telas. Ele pede o arquivo a instâncias públicas, na ordem: a que você configurar, a que já respondeu, `https://eu.yt.chocolatemoo53.com` e `https://yt.chocolatemoo53.com`. A qualidade Máxima pede o maior bitrate. A URL da próxima faixa é resolvida enquanto a atual toca. Se o endereço expirar, o app pede outro. O iframe do YouTube só entra se nenhuma instância entregar arquivo, com um aviso: ali pode haver anúncio e a tela apagada pode pausar. “Tocar no YouTube” continua disponível.

O que foi medido neste ambiente, em 5 de dezembro de 2026: `eu.yt.chocolatemoo53.com` respondeu 200 com CORS `*`. `yt.chocolatemoo53.com`, inv.nadeko.net e as APIs Piped testadas não entregaram áudio (403, 410, 500 ou sem CORS). O endereço devolvido pela instância que funciona aponta para um proxy (`yt-comp`) ou para o googlevideo com o IP do servidor da instância; daqui o arquivo em si voltou 403 ou foi bloqueado pelo navegador (ORB). Não deu para ouvir o stream real neste datacenter. Com um arquivo de áudio no lugar do stream, o teste no Chrome headless em viewport de celular mostrou: abrir a tela, minimizar e disparar `visibilitychange` oculto não pausam nem reiniciam; o tempo anda; a faixa seguinte entra sozinha; a letra abre sem parar o som. O Chrome desta máquina recusou `Page.setWebLifecycleState`. A tela realmente apagada num Android com o Brave instalado não foi executada aqui.

## Biblioteca de cada pessoa

Quem abre pela primeira vez vê uma tela vazia, com Adicionar música e Importar biblioteca. A discoteca do Raphael não vai mais dentro do aplicativo. Se este aparelho já tinha as faixas salvas, elas continuam. Baixar minha biblioteca gera `vitrola-biblioteca-AAAA-MM-DD.json` (no celular, compartilha o arquivo quando o navegador deixa; senão, baixa). Importar mescla sem repetir o vídeo ou substitui. Um perfil limpo importou o arquivo exportado, viu 199 faixas novas e manteve a biblioteca depois de recarregar. Listas longas são virtualizadas.

App: **Vitrola**. Discoteca no próprio aparelho, em português do Brasil. A biblioteca inicial é a sua: 200 entradas, 199 vídeos únicos, nas playlists **Audiofilia** e **Aline**, na ordem do Spotify. “Lanterna dos Afogados” aparece duas vezes na Aline e aponta para o mesmo vídeo.

## Tela apagada, por plataforma

O caminho que usa o Brave exatamente como você já usa é **Tocar no YouTube**. O botão monta `https://www.youtube.com/watch_videos?video_ids=...` com até 50 faixas a partir da atual e abre numa aba nova. Lá valem os Escudos e a reprodução em segundo plano. A fila daqui não é apagada: ao voltar, um aviso deixa ajustar se você pulou faixas e continuar no Vitrola, ou abrir a próxima leva de 50. Testei a URL gerada: a Aline começa em `d4Qxh8FsZjk` (“Tocando Em Frente”).

O player incorporado continua disponível para ouvir com a tela ligada. Ele monta o iframe, mostra a duração e preenche a sessão de mídia. Não garante a tela apagada. Não há celular Android nesta máquina.

- **Android, Brave, botão Tocar no YouTube.** Este é o caminho da tela apagada. Depende de **Configurações → Mídia → Reprodução em segundo plano** e dos Escudos ligados, os mesmos de youtube.com.
- **Android, player desta página.** O Brave não segura um iframe de outro site do mesmo jeito que segura o YouTube. Relato da comunidade, abril de 2025: o áudio do iframe para quando a tela apaga.
- **Android, Chrome.** Sem Escudos, e o iframe também pode pausar.
- **Computador.** A aba do YouTube segue tocando ao mudar de programa. A janela do Vitrola, com o player incorporado, pode parar se o sistema suspender a janela.
- **APK.** Não incluí. Um TWA abre no Chrome, então perde os Escudos do Brave. Um Capacitor com serviço em primeiro plano mantém o processo vivo, mas o próprio YouTube pausa o vídeo incorporado quando a página fica escondida. O pacote não entregaria a tela apagada e ainda sairia do Brave. O botão que abre youtube.com entrega.

Áudio direto, em Ajustes, continua opcional para quem tiver uma instância Invidious ou Piped. As públicas testadas daqui, em dezembro de 2026, estavam fora ou pediam chave.

## Qualidade do áudio

O padrão é **Máxima**. Em Ajustes dá para baixar para **Alta** ou **Econômica**, e ligar **Economizar dados móveis**.

O que cada caminho realmente faz:

- **Áudio direto** (instância Invidious ou Piped, opcional). Aqui o Vitrola escolhe o arquivo. Máxima pega o maior bitrate e, no empate, Opus. Alta pega o mais perto de 128 kbps. Econômica pega a faixa mais leve que ainda passa de 48 kbps. Economizar dados usa a Econômica.
- **Player incorporado.** A documentação do IFrame API, revisada em dezembro de 2026, diz que `setPlaybackQuality` não faz nada e que `suggestedQuality` é ignorado. O parâmetro `vq` não está na lista de parâmetros do player. O YouTube escolhe a faixa pela rede, pelo aparelho e pela conta. O bitrate de áudio costuma ficar em torno de 128 kbps AAC ou 160 kbps Opus, e a ajuda do YouTube diz que ele não acompanha a resolução do vídeo. O único sinal que ainda sobra é o tamanho do quadro: Máxima deixa o quadro grande, Alta reduz para 256×144, Econômica e a economia de dados deixam em 160×90. Isso tende a baixar menos imagem. Não promete áudio pior ou melhor.
- **Tocar no YouTube.** A URL `watch_videos` não leva pedido de qualidade. `vq` seria descartado. A aba segue o ajuste da conta YouTube e a rede. O botão diz isso.

Economizar dados também esconde o vídeo e recusa o botão de mostrar imagem, com um aviso.

## Anúncios

O Vitrola não coloca anúncio e não remove anúncio por conta própria.

Com os **Escudos do Brave ligados** (o padrão), o bloqueio de anúncio e de rastreador vale também dentro do iframe do YouTube. É o mesmo mecanismo de você ouvir o YouTube no Brave sem anúncio. Se os Escudos deixarem passar um anúncio costurado no vídeo, o app não tem como tirá-lo.

No Chrome, sem bloqueador, o player do YouTube pode mostrar anúncio. Não chamo o app de “sem anúncios” fora do Brave.

O caminho de áudio direto, quando existe, não tem espaço de anúncio, porque o player de vídeo nem abre.

Nada no app depende de analytics, cookie de terceiro ou fonte baixada de fora. As fontes vêm no próprio pacote. Os Escudos no modo padrão não precisam ser desligados. Se um modo agressivo bloquear o script do player, o app avisa em português e a discoteca continua editável.

## Instalar

Celular e tablet, Brave:

1. Abra o site no Brave.
2. Menu de três pontos → **Adicionar à tela inicial** ou **Instalar aplicativo**. No Brave de Android atual, o ícone reabre dentro do Brave. É o desejado: Escudos e reprodução em segundo plano são do navegador.
3. **Configurações → Mídia → Reprodução em segundo plano** (às vezes o nome fica em inglês, *Background play*).
4. Deixe os Escudos ligados.

Computador, Brave: ícone de instalar na barra de endereço, ou o menu do Brave, e instale o Vitrola.

Os mesmos passos estão em **Ajustes** no app, com abas Celular, Tablet e Computador.

## Importar as playlists

A leva atual já está dentro do app. As próximas ~3.600 faixas entram no mesmo formato, um JSON que é uma lista de objetos:

`title`, `artist`, `album`, `durationSec`, `youtubeId`, `youtubeUrl`, `playlist`, `spotifyTrack`, `confianca` (`alta`, `média` ou `baixa`), `alternativa` (`youtubeId`, `youtubeUrl`, `titulo`, `canal`, `durSec` ou `null`), `youtubeTitulo`, `youtubeCanal`, `youtubeDurSec`, `canalOficial`, `posicaoNaPlaylist`.

Em **Ajustes → Importar**, cole o texto ou escolha o arquivo. O app agrupa pelo campo `playlist`, respeita `posicaoNaPlaylist` e não reescreve faixa que já existe. Se você trocou o vídeo de uma faixa, a reimportação não desfaz a troca. A playlist só recebe o que ainda faltava.

Também entram: um link por linha, CSV (`url,title,artist,album,genre,tags,favorite`) e o backup que o próprio Vitrola exporta. Um link `playlist?list=` só é lido com a chave opcional da API do YouTube ou com a instância opcional. Sem isso, o YouTube não entrega a lista para uma página estática. O JSON acima não precisa de chave.

## Confiança do vídeo

Três faixas estão com confiança baixa e catorze com média. Todas têm alternativa. A etiqueta **Baixa** ou **Média** na linha é o toque: troca o vídeo na hora. A música e o artista continuam os do Spotify; muda o vídeo. **Desfazer** volta. Confiança alta, mesmo em canal não oficial, não ganha etiqueta — foram 52 casos em que título e duração bateram.

“Para rever” conta cada vídeo uma vez. “Lanterna dos Afogados” entra duas vezes na Aline, mas é o mesmo vídeo e a confiança é alta, então entra nas 100 faixas e não entra no “para rever”. Audiofilia tem 9, Aline tem 8, a discoteca tem 17. O 16 que apareceu numa captura era a mesma conta depois de uma troca já feita naquela sessão.

## O que foi testado

- Testes de lógica, inclusive o JSON real, a escolha de bitrate (máxima, alta, econômica), a saudação por hora local e a URL `watch_videos` em levas de 50, sem parâmetro de qualidade.
- Saudação no fuso America/Manaus: 15h, “Boa tarde”. No teste anterior a máquina estava em UTC à noite, por isso dizia “Boa noite”. O relógio é o do aparelho.
- `npm run build` gera o site estático e o service worker.
- No navegador, sem erro de console do app: início em 360, 390 e no tema claro; músicas; busca por Vangelis; playlist na ordem (Aline começa em “Tocando Em Frente”); troca de uma faixa baixa; tocador com capa, tempos e controles; fila; tablet 768 e 1024; desktop 1440; ajustes; recarregar offline com Audiofilia e Aline ainda na tela.
- Playback: iframe do YouTube montado e sessão de mídia com o título da faixa.

## Limites

- Audiofilia tem 2.822 faixas no Spotify e Aline 968. Aqui estão as 100 primeiras de cada. O restante entra pelo mesmo JSON.
- Álbum vem vazio, porque a página pública de embed não informa.
- A troca de um vídeo que aparece em mais de um lugar (a Lanterna) vale para todas as linhas daquele vídeo.
- Tela apagada não está garantida no player incorporado. O ajuste do Brave ajuda no site do YouTube, não necessariamente aqui.
- Não há instância pública de áudio direto confiável a partir deste ambiente, em dezembro de 2026.
- O app não baixa o arquivo de áudio.

## Hospedagem

O build é estático. Sem `VITE_BASE`, os arquivos usam caminho relativo e abrem numa subpasta. O workflow `.github/workflows/pages.yml` está pronto para GitHub Pages em `/vitrola/`: ele roda os testes, gera o site e publica só se o Pages do repositório estiver ligado em GitHub Actions. Não publiquei nada.

## Código

Repositório: `https://origin.cursor.com/git/raphael-almeida-dev/tmp-f769bbb529e5dd83`

Branch: `cursor/vitrola-player-2574`

```bash
npm install
npm test
npm run build
npm run preview
```
