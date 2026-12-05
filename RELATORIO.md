# Vitrola — relatório

App: **Vitrola**. Discoteca no próprio aparelho, em português do Brasil. A biblioteca inicial é a sua: 200 entradas, 199 vídeos únicos, nas playlists **Audiofilia** e **Aline**, na ordem do Spotify. “Lanterna dos Afogados” aparece duas vezes na Aline e aponta para o mesmo vídeo.

## Tela apagada, por plataforma

O caminho padrão é o player oficial do YouTube (`youtube.com/embed`), dentro da página, com a imagem da capa por cima. O vídeo só aparece se você pedir. A sessão de mídia recebe título, artista, play, pause, anterior, próxima e busca de 10 segundos.

Testado neste ambiente, em Chromium:

- O iframe monta, a interface passa a mostrar pausa (está tocando) e a duração, e `navigator.mediaSession.metadata.title` fica com o nome da faixa. Exemplo real: “Tocando Em Frente”, 3:30.
- Não há celular Android nesta máquina, então não deu para apagar uma tela de verdade. O comando interno do Chrome para simular a página escondida não existe nesta versão.

O que isso significa na prática:

- **Android, Brave.** A reprodução com a tela apagada que você já usa vale para o site do YouTube aberto no Brave, com **Reprodução em segundo plano** ligada. Um vídeo incorporado em outro site — e o Vitrola é outro site — o Brave não segura do mesmo jeito. Há relato na comunidade do Brave, de abril de 2025, de que o áudio para quando a tela apaga se o vídeo está num iframe. O app pede para o player continuar quando a página esconde, mas se o Brave congelar o quadro, esse pedido não chega. Não vou dizer que a tela apagada está garantida.
- **Android, Chrome.** O mesmo limite do iframe, e ainda por cima os anúncios, porque não há Escudos.
- **Computador, Brave.** A janela instalada segue tocando quando você muda de programa, enquanto a página continua viva. Bloquear a tela do computador pode suspender a janela. Também não há garantia.
- **Tablet.** Igual ao celular. O layout muda (barra lateral), o player é o mesmo.

Existe um segundo caminho, desligado por padrão: em **Ajustes → Áudio direto**, um endereço de API Invidious ou Piped. Aí o som sai de um elemento de áudio da própria página, que o Android trata como música e mantém com a tela apagada, com notificação. Em dezembro de 2026 as instâncias públicas testadas daqui estavam fora, fechadas ou exigindo chave (o Piped anunciou encerramento; o Cobalt responde que falta um JWT). Por isso o padrão é o player do YouTube, que toca. Se uma instância sua responder, o app usa o áudio direto sem você precisar atualizar o código.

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

## O que foi testado

- 14 testes de lógica, inclusive o JSON real: 199 vídeos, Audiofilia e Aline com 100 entradas cada, Lanterna duas vezes, 3 baixas e 14 médias com alternativa.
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

## Código

Repositório: `https://origin.cursor.com/git/raphael-almeida-dev/tmp-f769bbb529e5dd83`

Branch: `cursor/vitrola-player-2574`

```bash
npm install
npm test
npm run build
npm run preview
```
