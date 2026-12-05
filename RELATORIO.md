# Vitrola — relatório

## Sem anúncio na primeira faixa

O áudio direto não cai mais sozinho no iframe do YouTube. Se todas as instâncias falham, a música para e aparece um aviso. O player do YouTube só abre se você tocar nesse aviso. “Mostrar vídeo” pede o arquivo de vídeo da instância, num elemento `<video>`, e não o embed de youtube.com. Ao abrir o app, a lista de instâncias é checada (api.invidious.io mais uma lista embutida) e a faixa atual é resolvida antes do primeiro toque.

Numa partida fria de teste, com a instância respondendo, a primeira música saiu de `<audio>` e nenhum iframe foi criado, nem o script `iframe_api`. Quando todas as instâncias recusaram, também não houve iframe; só o botão manual. Neste datacenter a instância real às vezes não manda o cabeçalho CORS, e o arquivo de áudio dela chegou a responder 403. Nesse caso não há anúncio, e também não há som, até uma instância entregar o arquivo. Anúncio ainda pode aparecer se você escolher o player do YouTube ou abrir o site do YouTube. Um service worker antigo, com o código do iframe, é descartado pelo cache `vitrola-v4`; a página recarrega quando a versão nova assume.

## Som com a tela apagada

O motor principal é um único `<audio>` na página, fora das telas. Ele pede o arquivo a instâncias públicas, na ordem: a que você configurar, a que já respondeu, e as públicas que estiverem de pé. A qualidade Máxima pede o maior bitrate. A URL da próxima faixa é resolvida enquanto a atual toca. Se o endereço expirar, o app pede outro. Esse áudio é o que segue com a tela apagada. O iframe do YouTube só entra se você aceitar, quando nenhuma instância entrega arquivo: ali pode haver anúncio, e a tela apagada pode pausar.

O que foi medido neste ambiente, em 5 de dezembro de 2026: `eu.yt.chocolatemoo53.com` respondeu 200 com CORS `*`. `yt.chocolatemoo53.com`, inv.nadeko.net e as APIs Piped testadas não entregaram áudio (403, 410, 500 ou sem CORS). O endereço devolvido pela instância que funciona aponta para um proxy (`yt-comp`) ou para o googlevideo com o IP do servidor da instância; daqui o arquivo em si voltou 403 ou foi bloqueado pelo navegador (ORB). Não deu para ouvir o stream real neste datacenter. Com um arquivo de áudio no lugar do stream, o teste no Chrome headless em viewport de celular mostrou: abrir a tela, minimizar e disparar `visibilitychange` oculto não pausam nem reiniciam; o tempo anda; a faixa seguinte entra sozinha; a letra abre sem parar o som. O Chrome desta máquina recusou `Page.setWebLifecycleState`. A tela realmente apagada num Android com o Brave instalado não foi executada aqui.

## Biblioteca de cada pessoa

Quem abre pela primeira vez vê uma tela vazia, com Adicionar música e Importar biblioteca. A discoteca do Raphael não vai mais dentro do aplicativo. Se este aparelho já tinha as faixas salvas, elas continuam. Baixar minha biblioteca gera `vitrola-biblioteca-AAAA-MM-DD.json` (no celular, compartilha o arquivo quando o navegador deixa; senão, baixa). Importar mescla sem repetir o vídeo ou substitui. Um perfil limpo importou o arquivo exportado, viu 199 faixas novas e manteve a biblioteca depois de recarregar. Listas longas são virtualizadas.

App: **Vitrola**. Discoteca no próprio aparelho, em português do Brasil. A biblioteca inicial é a sua: 200 entradas, 199 vídeos únicos, nas playlists **Audiofilia** e **Aline**, na ordem do Spotify. “Lanterna dos Afogados” aparece duas vezes na Aline e aponta para o mesmo vídeo.

## Tela apagada, por plataforma

O caminho da tela apagada é o áudio direto, no elemento `<audio>` da página. “Abrir no YouTube” continua no menu Mais, e “Usar YouTube” aparece só quando o áudio direto falha. Nenhum dos dois é o caminho da tela apagada.

Não há celular Android nesta máquina. O que foi medido aqui, com um arquivo de áudio no lugar do stream, é que minimizar e um `visibilitychange` oculto não pausam o `<audio>`.

- **Android, áudio direto.** É o caminho normal. A reprodução em segundo plano do Brave (**Configurações → Mídia**) ajuda a página instalada a seguir.
- **Android, player do YouTube.** Só se você aceitar. O Brave não segura um iframe de outro site do mesmo jeito que segura o youtube.com. O áudio do iframe pode parar quando a tela apaga, e pode haver anúncio.
- **Computador.** A janela instalada segue ao mudar de programa. O sistema pode suspender a janela ao bloquear a tela.
- **APK.** Não há. A página instalada já toca o áudio direto. Um TWA abriria no Chrome.

Uma instância Invidious ou Piped sua, em Ajustes, entra na frente das públicas. As públicas testadas daqui, em dezembro de 2026, muitas vezes não entregaram o arquivo (403 ou sem CORS).

## Qualidade do áudio

O padrão é **Máxima**. Em Ajustes dá para baixar para **Alta** ou **Econômica**, e ligar **Economizar dados móveis**.

O que cada caminho realmente faz:

- **Áudio direto** (instância Invidious ou Piped, opcional). Aqui o Vitrola escolhe o arquivo. Máxima pega o maior bitrate e, no empate, Opus. Alta pega o mais perto de 128 kbps. Econômica pega a faixa mais leve que ainda passa de 48 kbps. Economizar dados usa a Econômica.
- **Player incorporado.** A documentação do IFrame API, revisada em dezembro de 2026, diz que `setPlaybackQuality` não faz nada e que `suggestedQuality` é ignorado. O parâmetro `vq` não está na lista de parâmetros do player. O YouTube escolhe a faixa pela rede, pelo aparelho e pela conta. O bitrate de áudio costuma ficar em torno de 128 kbps AAC ou 160 kbps Opus, e a ajuda do YouTube diz que ele não acompanha a resolução do vídeo. O único sinal que ainda sobra é o tamanho do quadro: Máxima deixa o quadro grande, Alta reduz para 256×144, Econômica e a economia de dados deixam em 160×90. Isso tende a baixar menos imagem. Não promete áudio pior ou melhor.
- **Aba do YouTube**, se você abrir a faixa por lá. A qualidade segue a conta e a rede. O app não manda bitrate nesse caso.

Economizar dados também esconde o vídeo e recusa o botão de mostrar imagem, com um aviso.

## Anúncios

O Vitrola não coloca anúncio e não remove anúncio por conta própria.

Os Escudos do Brave bloqueiam anúncio em youtube.com. Não bloqueiam do mesmo jeito um iframe do YouTube dentro do app instalado. O Vitrola não abre esse iframe sozinho. Se você escolher o player do YouTube, um anúncio ainda pode aparecer.

No Chrome, sem bloqueador, o mesmo iframe pode mostrar anúncio. O áudio direto não tem esse espaço.

O caminho de áudio direto, quando existe, não tem espaço de anúncio, porque o player de vídeo nem abre.

Nada no app depende de analytics, cookie de terceiro ou fonte baixada de fora. As fontes vêm no próprio pacote. Os Escudos no modo padrão não precisam ser desligados. Se um modo agressivo bloquear o script do player, o app avisa em português e a discoteca continua editável.

## Instalar

Celular e tablet, Brave:

1. Abra o site no Brave.
2. Menu de três pontos → **Adicionar à tela inicial** ou **Instalar aplicativo**. No Brave de Android atual, o ícone reabre dentro do Brave, e a reprodução em segundo plano fica nesse navegador.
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
- A tela apagada vale para o áudio direto. No player do YouTube, se você chegar a usá-lo, a página pode pausar. Nesta máquina não houve um Android com a tela realmente apagada.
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
