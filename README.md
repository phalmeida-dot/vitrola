# Vitrola

Discoteca pessoal do Raphael. A lista fica no aparelho e funciona sem rede. A internet só entra na hora de tocar.

A biblioteca inicial são as 100 primeiras faixas de **Audiofilia** e as 100 primeiras de **Aline**, na ordem original, cada uma ligada a um vídeo do YouTube que respondeu ao oEmbed. Faixas com confiança média ou baixa aparecem com uma etiqueta. Um toque troca o vídeo pela alternativa guardada. Outro toque desfaz.

A saudação usa a hora do aparelho: de manhã, de tarde, de noite.

A qualidade começa em **Máxima**. Em Ajustes dá para escolher Alta, Econômica ou Economizar dados móveis. Isso escolhe o arquivo no áudio direto. Se o player do YouTube entrar, o bitrate segue a rede e a conta: o YouTube ignora pedido de qualidade. A economia de dados deixa o vídeo escondido. O detalhe está no relatório.

O som padrão é um áudio da própria página e segue com a tela apagada. O player do YouTube só entra se você pedir, quando nenhuma instância entrega o arquivo: aí pode haver anúncio, e a tela apagada pode pausar. Não há APK. A página instalada já é o app.

## Rodar

```bash
npm install
npm test
npm run dev
```

Abra `http://127.0.0.1:5173` no Brave.

Para o site estático, que é o que se instala:

```bash
npm run build
npm run preview
```

A pasta `dist/` é o site. Qualquer hospedagem estática serve. O build usa caminho relativo, então também funciona numa subpasta. No GitHub Pages, o workflow `.github/workflows/pages.yml` publica em `/vitrola/` quando o repositório se chama vitrola e o Pages está ligado em GitHub Actions. Nada disso é publicado daqui.

## Instalar no Brave

O Brave é o navegador previsto. O áudio direto segue com a tela apagada. Os Escudos não cobrem um iframe do YouTube do jeito que cobrem youtube.com, e o Vitrola não abre esse iframe sozinho. O detalhe está no [relatório](RELATORIO.md).

No celular e no tablet: menu de três pontos → **Adicionar à tela inicial**. No Brave de Android isso abre de volta dentro do Brave, e é o que a gente quer. Em **Configurações → Mídia**, ative **Reprodução em segundo plano** (em algumas versões, *Background play*). Deixe os Escudos ligados.

No computador: ícone de instalar na barra de endereço, ou o menu do Brave → instalar o Vitrola.

O próprio app repete esses passos em **Ajustes**.

## Importar o restante

As próximas faixas entram no mesmo JSON desta leva: uma lista de objetos com `youtubeId`, `playlist`, `posicaoNaPlaylist`, `confianca` (`alta`, `média` ou `baixa`) e `alternativa`. Em **Ajustes → Importar**, cole o arquivo ou escolha o JSON. Faixa que já existe não é reescrita, então uma troca de vídeo que você fez não volta atrás. A playlist ganha só o que ainda não estava nela, na ordem do arquivo.

Também aceita links do YouTube (um por linha), CSV e o backup exportado pelo próprio Vitrola. Link de playlist do YouTube só é lido se houver uma chave opcional da API do YouTube ou uma instância Invidious/Piped, gravadas só neste aparelho.
