// Textos do app em três línguas. O português é a chave; {x} é um valor que entra no lugar.
export const LANGS = { pt: 'Português', es: 'Español', en: 'English' };
const LOCALES = { pt: 'pt-BR', es: 'es', en: 'en-US' };

// [português, inglês, espanhol]
export const TEXTS = [
  // abas e barra lateral
  ['Recentes', 'Recent', 'Recientes'],
  ['Antigos', 'Oldest', 'Antiguos'],
  ['Descobrir', 'Discover', 'Descubrir'],
  ['Resumos', 'Summaries', 'Resúmenes'],
  ['Revisitar', 'Revisit', 'Revisitar'],
  ['Mostrar só os posts com post-it', 'Show only posts with a sticky note', 'Mostrar solo los posts con nota'],
  ['Escreva aqui', 'Write here', 'Escribe aquí'],
  ['Tipo de referência', 'Reference type', 'Tipo de referencia'],
  ['Imagens', 'Images', 'Imágenes'],
  ['Vídeos', 'Videos', 'Videos'],
  ['Clique para trocar a cor. Segure e arraste até um post.', 'Click to change the color. Hold and drag onto a post.', 'Haz clic para cambiar el color. Mantén y arrastra hasta un post.'],
  ['Buscar atualizações', 'Check for updates', 'Buscar actualizaciones'],
  ['Procurando…', 'Checking…', 'Buscando…'],
  ['Você já tem a versão mais nova.', 'You already have the latest version.', 'Ya tienes la versión más nueva.'],
  ['Atualizar para a versão {n}', 'Update to version {n}', 'Actualizar a la versión {n}'],
  ['Não deu para procurar agora. Confira a internet.', 'Could not check right now. Check your internet.', 'No se pudo buscar ahora. Revisa internet.'],
  ['Post-it', 'Sticky note', 'Nota'],
  ['Tirar o post-it', 'Remove sticky note', 'Quitar la nota'],
  ['Post-it tirado.', 'Sticky note removed.', 'Nota quitada.'],
  ['Nenhum post com post-it aqui. Arraste um da caixinha no canto até um post.', 'No posts with sticky notes here. Drag one from the pad in the corner onto a post.', 'Ningún post con nota aquí. Arrastra una del bloc de la esquina hasta un post.'],
  ['Nenhuma pasta com post-it.', 'No folders with sticky notes.', 'Ninguna carpeta con notas.'],
  ['Mudar a cor', 'Change color', 'Cambiar el color'],
  ['Mudar a cor de {name}', 'Change the color of {name}', 'Cambiar el color de {name}'],
  ['Clique em um nome para mudar e na bolinha para trocar a cor. São as etiquetas que você põe nos posts.', 'Click a name to change it and the dot to change its color. These are the labels you put on posts.', 'Haz clic en un nombre para cambiarlo y en el punto para cambiar el color. Son las etiquetas que pones en los posts.'],
  ['Referências', 'References', 'Referencias'],
  ['Favoritos', 'Favorites', 'Favoritos'],
  ['Filtros', 'Filters', 'Filtros'],
  ['Abrir filtros', 'Open filters', 'Abrir filtros'],
  ['Ordem', 'Order', 'Orden'],
  ['Seções', 'Sections', 'Secciones'],
  ['Status', 'Status', 'Estado'],
  ['Autores', 'Authors', 'Autores'],
  ['Todos', 'All', 'Todos'],
  ['Sem seção', 'No section', 'Sin sección'],
  ['+ Nova', '+ New', '+ Nueva'],
  ['Ordenar seções', 'Sort sections', 'Ordenar secciones'],
  ['Ordenar autores', 'Sort authors', 'Ordenar autores'],
  ['Ordem alfabética', 'Alphabetical order', 'Orden alfabético'],
  ['Mostrar mais', 'Show more', 'Mostrar más'],
  ['Faltam {n}', '{n} left', 'Faltan {n}'],
  ['Sua ordem: segure e arraste', 'Your order: hold and drag', 'Tu orden: mantén y arrastra'],
  ['Do que tem mais para o que tem menos', 'Most to least posts', 'De más a menos posts'],
  ['Do que tem menos para o que tem mais', 'Least to most posts', 'De menos a más posts'],
  ['Configurar seções', 'Section settings', 'Configurar secciones'],
  ['Configurar status', 'Status settings', 'Configurar estados'],
  ['Menos colunas', 'Fewer columns', 'Menos columnas'],
  ['Mais colunas', 'More columns', 'Más columnas'],
  ['{n} coluna', '{n} column', '{n} columna'],
  ['{n} colunas', '{n} columns', '{n} columnas'],
  ['Trocar para Feed View', 'Switch to Feed View', 'Cambiar a Feed View'],
  ['Trocar para Gallery View', 'Switch to Gallery View', 'Cambiar a Gallery View'],
  ['Buscar por palavra ou assunto', 'Search by word or topic', 'Buscar por palabra o tema'],
  ['Buscar novos salvos no X', 'Fetch new bookmarks from X', 'Buscar nuevos guardados en X'],
  ['Buscar salvos mais antigos no X', 'Fetch older bookmarks from X', 'Buscar guardados más antiguos en X'],
  ['Buscar até 400 salvos mais antigos? Custa até US$ 0,40 na API do X.', 'Fetch up to 400 older bookmarks? It costs up to US$0.40 on the X API.', '¿Buscar hasta 400 guardados más antiguos? Cuesta hasta US$ 0,40 en la API de X.'],

  // atualização do app
  ['Nova atualização', 'New update', 'Nueva actualización'],
  ['Agora não', 'Not now', 'Ahora no'],
  ['Bookmarks atualizado para a versão {n}', 'Bookmarks updated to version {n}', 'Bookmarks se actualizó a la versión {n}'],
  ['Ver o que mudou', 'See what changed', 'Ver qué cambió'],
  ['Atualizar', 'Update', 'Actualizar'],
  ['Baixando… {n}%', 'Downloading… {n}%', 'Descargando… {n}%'],
  ['Instalando, já volto…', 'Installing, be right back…', 'Instalando, ya vuelvo…'],
  ['Não deu certo. Tentar de novo', 'That did not work. Try again', 'No funcionó. Intentar de nuevo'],
  ['Versão {n}', 'Version {n}', 'Versión {n}'],

  // andamento
  ['Lendo seus salvos no X…', 'Reading your bookmarks on X…', 'Leyendo tus guardados en X…'],
  ['Organizando, faltam {n}', 'Organizing, {n} left', 'Organizando, faltan {n}'],
  ['Descobrindo os assuntos dos seus salvos para criar as seções…', 'Finding the topics in your bookmarks to create sections…', 'Descubriendo los temas de tus guardados para crear las secciones…'],
  ['Montando as pastas da aba Resumos, falta 1 seção', 'Building the Summaries folders, 1 section left', 'Armando las carpetas de Resúmenes, falta 1 sección'],
  ['Montando as pastas da aba Resumos, faltam {n} seções', 'Building the Summaries folders, {n} sections left', 'Armando las carpetas de Resúmenes, faltan {n} secciones'],
  ['Traduzindo, faltam {n} textos', 'Translating, {n} texts left', 'Traduciendo, faltan {n} textos'],
  ['Separando as artes para Referências…', 'Picking out artwork for References…', 'Separando las obras de arte para Referencias…'],
  ['Conferindo as seções novas, faltam {n}', 'Checking the new sections, {n} left', 'Revisando las secciones nuevas, faltan {n}'],
  ['Procurando assuntos em comum…', 'Looking for shared topics…', 'Buscando temas en común…'],
  ['Seus salvos já estão todos aqui. A busca por assunto ainda vai estudar {n} deles', 'All your bookmarks are here. Topic search still has {n} of them to study', 'Tus guardados ya están todos aquí. La búsqueda por tema aún va a estudiar {n} de ellos'],
  ['Última busca: {date}. Gasto estimado no X este mês: {cost}', 'Last check: {date}. Estimated X cost this month: {cost}', 'Última búsqueda: {date}. Gasto estimado en X este mes: {cost}'],
  ['X não conectado', 'X not connected', 'X no conectado'],
  ['O app foi fechado. Abra de novo.', 'The app was closed. Open it again.', 'La app se cerró. Ábrela de nuevo.'],

  // legendas e telas vazias
  ['{n} com essas palavras', '{n} with these words', '{n} con esas palabras'],
  ['{n} parecidos pelo assunto', '{n} similar by topic', '{n} parecidos por el tema'],
  [' e ', ' and ', ' y '],
  ['Salvos antigos para rever. Na segunda-feira chegam outros.', 'Old bookmarks worth another look. New ones arrive on Monday.', 'Guardados antiguos para volver a ver. El lunes llegan otros.'],
  ['{n} referências visuais. Clique na imagem embaixo de um post para tirar daqui ou colocar.', '{n} visual references. Click the picture icon below a post to add or remove it.', '{n} referencias visuales. Haz clic en la imagen debajo de un post para quitarlo o agregarlo.'],
  ['Salvos que falam da mesma coisa, juntos em pastas com um resumo do que tem dentro.', 'Bookmarks about the same thing, grouped in folders with a summary of what is inside.', 'Guardados que hablan de lo mismo, juntos en carpetas con un resumen de lo que hay dentro.'],
  ['Todas as pastas', 'All folders', 'Todas las carpetas'],
  ['{n} post', '{n} post', '{n} post'],
  ['{n} posts', '{n} posts', '{n} posts'],
  ['Nenhuma pasta com essas palavras.', 'No folder with these words.', 'Ninguna carpeta con esas palabras.'],
  ['As pastas aparecem aqui depois que você colocar a chave do Gemini.', 'Folders show up here once you add your Gemini key.', 'Las carpetas aparecen aquí cuando pongas la clave de Gemini.'],
  ['O Gemini está juntando seus salvos em pastas. Elas aparecem aqui sozinhas.', 'Gemini is grouping your bookmarks into folders. They will show up here on their own.', 'Gemini está juntando tus guardados en carpetas. Aparecen aquí solas.'],
  ['Esta seção ainda não tem posts parecidos o bastante para virar uma pasta.', 'This section does not have enough similar posts for a folder yet.', 'Esta sección todavía no tiene suficientes posts parecidos para una carpeta.'],
  ['Seus salvos vão aparecer aqui depois que você conectar o X.', 'Your bookmarks will show up here once you connect X.', 'Tus guardados aparecerán aquí cuando conectes X.'],
  ['Nenhum favorito aqui ainda. Marque a estrela embaixo de um post.', 'No favorites here yet. Click the star below a post.', 'Ningún favorito aquí todavía. Marca la estrella debajo de un post.'],
  ['Nenhuma referência com esses filtros.', 'No references with these filters.', 'Ninguna referencia con esos filtros.'],
  ['Nada marcado aqui ainda. Use o botão de status embaixo de um post.', 'Nothing marked here yet. Use the status button below a post.', 'Nada marcado aquí todavía. Usa el botón de estado debajo de un post.'],
  ['Nenhum post encontrado com esses filtros.', 'No posts found with these filters.', 'No se encontró ningún post con esos filtros.'],

  // embaixo de cada post
  ['Post do X', 'X post', 'Post de X'],
  ['Post sem texto', 'Post without text', 'Post sin texto'],
  ['(sem texto)', '(no text)', '(sin texto)'],
  ['Favoritar', 'Favorite', 'Marcar como favorito'],
  ['Mudar seção', 'Change section', 'Cambiar sección'],
  ['Abrir no X', 'Open on X', 'Abrir en X'],
  ['Tirar dos salvos', 'Remove from the app', 'Quitar de los guardados'],
  ['Segure e arraste até uma seção', 'Hold and drag to a section', 'Mantén y arrastra hasta una sección'],
  ['Ainda não organizado', 'Not organized yet', 'Aún sin organizar'],
  ['Tirar das Referências', 'Remove from References', 'Quitar de Referencias'],
  ['Colocar nas Referências', 'Add to References', 'Poner en Referencias'],
  ['Marcar status', 'Set status', 'Marcar estado'],
  ['Tirar o status', 'Clear status', 'Quitar el estado'],
  ['Quero testar', 'Want to try', 'Quiero probar'],
  ['Já usei', 'Already used', 'Ya lo usé'],
  ['O X não mostra mais este post. Esta é a cópia guardada no app.', 'X no longer shows this post. This is the copy kept in the app.', 'X ya no muestra este post. Esta es la copia guardada en la app.'],

  // avisos
  ['Já está em {name}', 'Already in {name}', 'Ya está en {name}'],
  ['Também está em {name}', 'Now also in {name}', 'También está en {name}'],
  ['Tirado do app', 'Removed from the app', 'Quitado de la app'],
  ['Desfazer', 'Undo', 'Deshacer'],

  // configurar seções e status
  ['Clique em um nome para mudar. O ícone de imagem diz se os posts da seção aparecem em Referências.', 'Click a name to change it. The picture icon tells whether the section shows up in References.', 'Haz clic en un nombre para cambiarlo. El ícono de imagen indica si los posts de la sección aparecen en Referencias.'],
  ['Nova seção', 'New section', 'Nueva sección'],
  ['Novo status', 'New status', 'Nuevo estado'],
  ['Os posts continuam salvos no app.', 'The posts stay in the app.', 'Los posts siguen en la app.'],
  ['Os posts continuam salvos, só perdem a etiqueta.', 'The posts stay, they only lose the label.', 'Los posts siguen ahí, solo pierden la etiqueta.'],
  ['Nome de {name}', 'Name of {name}', 'Nombre de {name}'],
  ['Aparece em Referências', 'Shows up in References', 'Aparece en Referencias'],
  ['Não aparece em Referências', 'Does not show up in References', 'No aparece en Referencias'],
  ['Apagar', 'Delete', 'Borrar'],
  ['Apagar {name}', 'Delete {name}', 'Borrar {name}'],
  ['Apagar?', 'Delete?', '¿Borrar?'],
  ['Não', 'No', 'No'],
  ['Adicionar', 'Add', 'Agregar'],
  ['Pronto', 'Done', 'Listo'],
  ['Nome da nova seção', 'Name of the new section', 'Nombre de la nueva sección'],
  ['Seções deste post', 'Sections of this post', 'Secciones de este post'],
  ['Salvar', 'Save', 'Guardar'],
  ['Cancelar', 'Cancel', 'Cancelar'],
  ['Confirmar', 'Confirm', 'Confirmar'],

  // configurar
  ['Configurar', 'Settings', 'Configurar'],
  ['Cada pessoa usa as próprias chaves. Elas e os seus salvos ficam só neste computador.', 'Everyone uses their own keys. They and your bookmarks stay only on this computer.', 'Cada persona usa sus propias claves. Ellas y tus guardados quedan solo en esta computadora.'],
  ['Entre no', 'Sign in to the', 'Entra en el'],
  ['painel de desenvolvedor do X', 'X developer console', 'panel de desarrollador de X'],
  ['com a sua conta e coloque um pouco de crédito. Ler 1.000 salvos custa perto de US$ 1, e no dia a dia são centavos.', 'with your account and add a little credit. Reading 1,000 bookmarks costs about US$1, and day to day it is cents.', 'con tu cuenta y carga un poco de crédito. Leer 1.000 guardados cuesta cerca de US$ 1, y en el día a día son centavos.'],
  ['Lá, crie um app do tipo', 'There, create an app of type', 'Allí, crea una app del tipo'],
  [', só com permissão de leitura (', ', with read permission only (', ', solo con permiso de lectura ('],
  ['), e cadastre exatamente este endereço de retorno (callback):', '), and register exactly this callback address:', '), y registra exactamente esta dirección de retorno (callback):'],
  ['Crie uma chave gratuita no', 'Create a free key in', 'Crea una clave gratuita en'],
  ['. É ela que organiza os posts.', '. It is what organizes the posts.', '. Es la que organiza los posts.'],
  ['Não ative o faturamento (billing).', 'Do not turn on billing.', 'No actives la facturación (billing).'],
  ['Sem ele, a chave continua grátis e nunca cobra nada.', 'Without it, the key stays free and never charges anything.', 'Sin ella, la clave sigue gratis y nunca cobra nada.'],
  ['Cole o Client ID e a chave abaixo, salve e entre com o X.', 'Paste the Client ID and the key below, save, and sign in with X.', 'Pega el Client ID y la clave abajo, guarda y entra con X.'],
  ['Client ID do X', 'X Client ID', 'Client ID de X'],
  ['Client Secret do X (só se o app não for Native)', 'X Client Secret (only if the app is not Native)', 'Client Secret de X (solo si la app no es Native)'],
  ['Chave do Gemini', 'Gemini key', 'Clave de Gemini'],
  ['já salvo', 'already saved', 'ya guardado'],
  ['já salva', 'already saved', 'ya guardada'],
  ['Entrar no X de novo', 'Sign in to X again', 'Entrar en X de nuevo'],
  ['Entrar com o X', 'Sign in with X', 'Entrar con X'],
  ['Fechar', 'Close', 'Cerrar'],
  ['Créditos', 'Credits', 'Créditos'],
  ['Configurações', 'Settings', 'Configuración'],
  ['Histórico de atualizações', 'Update history', 'Historial de actualizaciones'],
  ['a sua', 'yours', 'la tuya'],
  ['Portfólio', 'Portfolio', 'Portafolio'],
  ['Língua', 'Language', 'Idioma'],

  // janela e página do fim do login
  ['Recortar', 'Cut', 'Cortar'],
  ['Copiar', 'Copy', 'Copiar'],
  ['Colar', 'Paste', 'Pegar'],
  ['Não deu para entrar', 'Could not sign in', 'No se pudo entrar'],
  ['Tudo certo!', 'All set!', '¡Todo listo!'],
  ['Sua conta foi conectada.', 'Your account is connected.', 'Tu cuenta está conectada.'],
  ['Pode fechar esta aba e voltar para o Bookmarks.', 'You can close this tab and go back to Bookmarks.', 'Puedes cerrar esta pestaña y volver a Bookmarks.'],
  ['O Bookmarks já está aberto de outro jeito (a janela preta antiga, por exemplo). Feche a outra e abra de novo.', 'Bookmarks is already open somewhere else. Close the other one and open it again.', 'Bookmarks ya está abierto en otro lado. Cierra el otro y ábrelo de nuevo.'],
  ['Não deu para abrir: {detail}', 'Could not open: {detail}', 'No se pudo abrir: {detail}'],

  // erros
  ['Limite gratuito do Gemini atingido. Continuo sozinho mais tarde.', 'Gemini free limit reached. I will continue on my own later.', 'Se alcanzó el límite gratuito de Gemini. Sigo solo más tarde.'],
  ['O Gemini está lotado agora. Tento de novo sozinho daqui a pouco.', 'Gemini is overloaded right now. I will try again shortly.', 'Gemini está saturado ahora. Lo intento de nuevo en un rato.'],
  ['O Gemini não respondeu a tempo. Tento de novo sozinho daqui a pouco.', 'Gemini did not answer in time. I will try again shortly.', 'Gemini no respondió a tiempo. Lo intento de nuevo en un rato.'],
  ['O Gemini devolveu uma resposta incompleta. Tento de novo sozinho daqui a pouco.', 'Gemini returned an incomplete answer. I will try again shortly.', 'Gemini devolvió una respuesta incompleta. Lo intento de nuevo en un rato.'],
  ['O Gemini devolveu um índice incompleto.', 'Gemini returned an incomplete index.', 'Gemini devolvió un índice incompleto.'],
  ['O Gemini respondeu com erro {status}. {detail}', 'Gemini answered with error {status}. {detail}', 'Gemini respondió con error {status}. {detail}'],
  ['A seção precisa de um nome.', 'The section needs a name.', 'La sección necesita un nombre.'],
  ['Seção inválida.', 'Invalid section.', 'Sección inválida.'],
  ['Já existe uma seção com esse nome.', 'There is already a section with that name.', 'Ya existe una sección con ese nombre.'],
  ['Seção não encontrada.', 'Section not found.', 'Sección no encontrada.'],
  ['Ordem inválida.', 'Invalid order.', 'Orden inválido.'],
  ['Post inválido.', 'Invalid post.', 'Post inválido.'],
  ['O status precisa de um nome.', 'The status needs a name.', 'El estado necesita un nombre.'],
  ['Já existe um status com esse nome.', 'There is already a status with that name.', 'Ya existe un estado con ese nombre.'],
  ['Status não encontrado.', 'Status not found.', 'Estado no encontrado.'],
  ['Língua inválida.', 'Invalid language.', 'Idioma inválido.'],
  ['Não dá mais para desfazer.', 'It can no longer be undone.', 'Ya no se puede deshacer.'],
  ['Login inválido ou expirado. Tente entrar de novo.', 'Invalid or expired sign-in. Try signing in again.', 'Inicio de sesión inválido o vencido. Intenta entrar de nuevo.'],
  ['Esses salvos são de outra conta do X. Entre com a mesma conta de antes.', 'These bookmarks belong to another X account. Sign in with the same account as before.', 'Estos guardados son de otra cuenta de X. Entra con la misma cuenta de antes.'],
  ['A conexão com o X expirou. Entre de novo.', 'The connection to X expired. Sign in again.', 'La conexión con X venció. Entra de nuevo.'],
  ['O X recusou o login: {detail}', 'X refused the sign-in: {detail}', 'X rechazó el inicio de sesión: {detail}'],
  ['Entre com a sua conta do X.', 'Sign in with your X account.', 'Entra con tu cuenta de X.'],
  ['Acabaram os créditos da API do X. Recarregue no painel de desenvolvedor.', 'You are out of X API credits. Top up in the developer console.', 'Se acabaron los créditos de la API de X. Recárgalos en el panel de desarrollador.'],
  ['O X pediu para esperar um pouco. Tento de novo mais tarde.', 'X asked to wait a bit. I will try again later.', 'X pidió esperar un poco. Lo intento más tarde.'],
  ['O X respondeu com erro {status}. {detail}', 'X answered with error {status}. {detail}', 'X respondió con error {status}. {detail}'],
  ['Trava de gasto: o app já leu o máximo que se permite por mês no X. Volta no mês que vem.', 'Spending cap: the app has already read the most it allows itself per month on X. Back next month.', 'Tope de gasto: la app ya leyó el máximo que se permite por mes en X. Vuelve el mes que viene.'],
  ['Pedido grande demais.', 'Request too large.', 'Pedido demasiado grande.'],
  ['Pedido inválido.', 'Invalid request.', 'Pedido inválido.'],
  ['A autorização no X foi cancelada.', 'The X authorization was canceled.', 'Se canceló la autorización en X.'],
  ['Não encontrado.', 'Not found.', 'No encontrado.'],
  ['Erro interno.', 'Internal error.', 'Error interno.'],
  ['Origem não permitida.', 'Origin not allowed.', 'Origen no permitido.'],
];

const known = new Map(TEXTS.map(([pt, en, es]) => [pt, { pt, en, es }]));
// Mensagens que chegam prontas do servidor, já com os valores dentro.
const patterns = TEXTS.filter(([pt]) => /\{(status|detail)\}/.test(pt)).map(([pt]) => [
  new RegExp(`^${pt.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/ \{detail\}/, ' ?(?<detail>[^]*)').replace(/\{status\}/, '(?<status>\\d+)')}$`), pt]);

export function translate(lang, text, values) {
  let found = known.get(text);
  if (!found && lang !== 'pt' && typeof text === 'string') {
    for (const [pattern, key] of patterns) {
      const match = pattern.exec(text);
      if (match) { found = known.get(key); values = match.groups; break; }
    }
  }
  const out = found?.[lang] ?? text;
  return values ? out.replace(/\{(\w+)\}/g, (all, key) => values[key] ?? all).trim() : out;
}

// ---------- na tela ----------
let current = 'pt';
export const t = (text, values) => translate(current, text, values);
export const locale = () => LOCALES[current];
export const language = () => current;

const fixed = []; // textos que já vêm escritos na página
function collect(root) {
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const node = walk.currentNode;
    const text = node.data.trim();
    if (known.has(text)) { const around = node.data.split(text); fixed.push((lang) => { node.data = around[0] + translate(lang, text) + around[1]; }); }
  }
  for (const node of root.querySelectorAll('[title], [placeholder], [aria-label]')) {
    for (const name of ['title', 'placeholder', 'aria-label']) {
      const text = node.getAttribute(name);
      if (known.has(text)) fixed.push((lang) => node.setAttribute(name, translate(lang, text)));
    }
  }
}
export function setLanguage(lang) {
  if (!LANGS[lang]) return;
  if (!fixed.length) collect(document.body);
  current = lang;
  document.documentElement.lang = LOCALES[lang];
  for (const apply of fixed) apply(lang);
}
