// O que mudou em cada versão, da mais nova para a mais antiga. Aparece em Configurar > Histórico de atualizações.
// A primeira da lista tem que ser a mesma versão do package.json.
export const VERSIONS = [
  {
    version: '1.0.7',
    date: '2026-12-21',
    pt: ['A roda do mouse rola só onde ele está: a barra da esquerda não empurra mais o feed, e o contrário também.', 'Caixinha de post-its: um clique troca a cor, segurar ou arrastar pega um post-it daquela cor.', 'Um clique no post-it colado abre para escrever.', 'A página não rola mais sozinha depois de soltar um post-it.', 'A folha de cima da caixinha levanta do topo.'],
    en: ['The mouse wheel only scrolls what is under it: the left bar no longer pushes the feed, and the other way around.', 'Sticky note pad: one click changes the color, hold or drag to take a note of that color.', 'One click on a stuck note opens it for writing.', 'The page no longer keeps scrolling by itself after dropping a note.', 'The top sheet of the pad lifts from the top.'],
    es: ['La rueda del ratón solo desplaza lo que está debajo: la barra izquierda ya no empuja el feed, y al revés tampoco.', 'Bloc de notas: un clic cambia el color, mantener o arrastrar toma una nota de ese color.', 'Un clic en la nota pegada la abre para escribir.', 'La página ya no sigue desplazándose sola después de soltar una nota.', 'La hoja de arriba del bloc se levanta desde arriba.'],
  },
  {
    version: '1.0.6',
    date: '2026-12-21',
    pt: ['Botão "Buscar atualizações" no histórico, e a busca automática agora acontece a cada 30 minutos.', 'Dentro de uma pasta dos Resumos, os posts seguem o Layout Setting, como nas outras abas.', 'Post-its com cores sólidas e sem sombra. Um clique troca a cor (amarelo, laranja, rosa e verde); dois cliques abrem para escrever.', 'Caixinha de post-its nova: um bloquinho grosso, de cor sólida.'],
    en: ['"Check for updates" button in the history, and the automatic check now runs every 30 minutes.', 'Inside a Summaries folder, posts follow the Layout Setting like the other tabs.', 'Sticky notes in solid colors with no shadow. One click changes the color (yellow, orange, pink and green); double-click to write.', 'New sticky note pad: one thick, solid-colored block.'],
    es: ['Botón "Buscar actualizaciones" en el historial, y la búsqueda automática ahora ocurre cada 30 minutos.', 'Dentro de una carpeta de Resúmenes, los posts siguen el Layout Setting como en las otras pestañas.', 'Notas con colores sólidos y sin sombra. Un clic cambia el color (amarillo, naranja, rosa y verde); doble clic para escribir.', 'Bloc de notas nuevo: un bloque grueso de color sólido.'],
  },
  {
    version: '1.0.5',
    date: '2026-12-21',
    pt: ['Post-its: arraste um da caixinha no canto e cole em cima de um tweet para anotar. Ele fica naquele tweet em qualquer aba.', 'Botão de post-it ao lado da busca: mostra só os posts com post-it.', 'Cada status pode ter a cor que você quiser.', 'As cores das pastas dos Resumos foram sorteadas de novo, agora entre as 20.', 'Nas configurações, um aviso para não ativar o faturamento do Gemini.'],
    en: ['Sticky notes: drag one from the pad in the corner and stick it on a tweet. It stays on that tweet in every tab.', 'Sticky note button next to search: shows only posts with notes.', 'Each status can have the color you want.', 'Summaries folder colors were drawn again, now from all 20.', 'In settings, a reminder not to turn on Gemini billing.'],
    es: ['Notas: arrastra una del bloc de la esquina y pégala sobre un tweet. Se queda en ese tweet en cualquier pestaña.', 'Botón de notas junto a la búsqueda: muestra solo los posts con nota.', 'Cada estado puede tener el color que quieras.', 'Los colores de las carpetas de Resúmenes se sortearon de nuevo, ahora entre los 20.', 'En la configuración, un aviso para no activar la facturación de Gemini.'],
  },
  {
    version: '1.0.4',
    date: '2026-12-21',
    pt: ['A aba Resgate agora se chama Revisitar.', 'Pastas dos Resumos com 20 cores, vermelho incluído.', 'Barra da esquerda sem a barrinha de rolagem: um degradê mostra quando tem mais coisa para ver.'],
    en: ['The Rediscover tab is now called Revisit.', 'Summaries folders in 20 colors, red included.', 'Left sidebar without the scrollbar: a fade shows when there is more to see.'],
    es: ['La pestaña Rescate ahora se llama Revisitar.', 'Carpetas de Resúmenes con 20 colores, rojo incluido.', 'Barra de la izquierda sin la barra de desplazamiento: un degradado muestra cuando hay más para ver.'],
  },
  {
    version: '1.0.3',
    date: '2026-12-21',
    pt: ['A setinha ao lado de Seções, Status e Autores agora abre e fecha.'],
    en: ['The arrow next to Sections, Status and Authors now opens and closes them.'],
    es: ['La flecha junto a Secciones, Estados y Autores ahora abre y cierra.'],
  },
  {
    version: '1.0.2',
    date: '2026-12-21',
    pt: ['O app agora se chama Bookmarks.', 'Resumos com cor: cada pasta tem a sua, e ela não muda mais.', 'Segure e arraste uma pasta dos Resumos para mudar a ordem. Ela fica do jeito que você deixar.', 'Atualização mais rápida: a versão nova é preparada com o app aberto e só fecha na hora da troca.'],
    en: ['The app is now called Bookmarks.', 'Colorful Summaries: each folder has its own color, and it never changes.', 'Hold and drag a Summaries folder to change the order. It stays the way you leave it.', 'Faster updates: the new version is prepared while the app is open and it only closes to switch.'],
    es: ['La app ahora se llama Bookmarks.', 'Resúmenes con color: cada carpeta tiene el suyo y no cambia más.', 'Mantén y arrastra una carpeta de Resúmenes para cambiar el orden. Se queda como la dejes.', 'Actualización más rápida: la versión nueva se prepara con la app abierta y solo se cierra para el cambio.'],
  },
  {
    version: '1.0.1',
    date: '2026-12-21',
    pt: ['Depois de atualizar, o app confirma a versão nova e mostra o que mudou.'],
    en: ['After updating, the app confirms the new version and shows what changed.'],
    es: ['Después de actualizar, la app confirma la versión nueva y muestra qué cambió.'],
  },
  {
    version: '1.0.0',
    date: '2026-12-21',
    pt: [
      'Primeira versão do Salvos como programa.',
      'Seções criadas a partir do que você salva, com um resumo em cada post.',
      'Aba Resumos: pastas de posts sobre o mesmo assunto, com uma sinopse.',
      'Resgate, Referências, Favoritos, status e busca por assunto.',
      'Português, Espanhol e Inglês.',
    ],
    en: [
      'First version of Salvos as a desktop app.',
      'Sections created from what you save, with a summary on each post.',
      'Summaries tab: folders of posts about the same topic, with a synopsis.',
      'Rediscover, References, Favorites, status and topic search.',
      'Portuguese, Spanish and English.',
    ],
    es: [
      'Primera versión de Salvos como programa.',
      'Secciones creadas a partir de lo que guardas, con un resumen en cada post.',
      'Pestaña Resúmenes: carpetas de posts sobre el mismo tema, con una sinopsis.',
      'Rescate, Referencias, Favoritos, estados y búsqueda por tema.',
      'Portugués, español e inglés.',
    ],
  },
];
