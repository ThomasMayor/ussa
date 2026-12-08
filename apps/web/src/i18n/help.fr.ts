const readingRowTitle = 'Lire une rangée'
const lineTitle = "Tous les départs d'une ligne"
const homeScreenTitle = "Sur l'écran d'accueil du téléphone"

export const helpFr = {
  'help.title': 'Aide',
  'help.intro':
    "Le mode d'emploi de chaque écran. Les encadrés «\u00A0Exemple\u00A0» montrent des morceaux de l'app avec des données inventées, jamais les départs réels.",
  'help.example': 'Exemple',
  'help.example.name': 'Exemple\u00A0: {caption}',
  'help.example.item': 'Exemple\u00A0:',

  'help.essentials.title': "L'essentiel",
  'help.essentials.lead':
    '{app} trouve votre position et montre, sans un geste, les prochains départs en temps réel des arrêts autour de vous. Le but\u00A0: savoir en moins de 3\u00A0secondes vers quel départ courir.',
  'help.essentials.opening.term': "À l'ouverture",
  'help.essentials.opening.text':
    "L'app rouvre le dernier tableau choisi qui a répondu\u00A0: les arrêts autour de vous, ou le tableau d'un favori, arrêt ou lieu enregistré. Sans favori, c'est toujours le tableau autour de vous.",
  'help.essentials.radius.term': 'La zone',
  'help.essentials.radius.text':
    "Les arrêts sont cherchés à moins de {nearby}\u00A0m. Quand aucun n'y est, la carte d'état propose d'élargir à {wider}\u00A0m, puis à {widest}\u00A0m.",
  'help.essentials.refresh.term': 'La mise à jour',
  'help.essentials.refresh.text':
    "Le tableau se met à jour tout seul toutes les {seconds}\u00A0s tant que l'app est visible. Après {minutes}\u00A0min sans mise à jour réussie, les données sont dites «\u00A0{stale}\u00A0».",
  'help.essentials.walking.term': 'La marche',
  'help.essentials.walking.text': `Une marche à {speed}\u00A0km/h, détours compris, dit si vous pouvez encore attraper un départ. L'exemple du chapitre «\u00A0${readingRowTitle}\u00A0» montre le marcheur et le temps de marche.`,

  'help.start.title': "La page d'accueil",
  'help.start.lead': "Elle propose les arrêts autour de vous, vos favoris et la recherche d'un arrêt.",
  'help.start.nearby.term': '{nearby}',
  'help.start.nearby.text': 'Ouvre le tableau des arrêts autour de vous.',
  'help.start.favourites.term': 'Vos favoris',
  'help.start.favourites.text':
    "Touchez un favori pour ouvrir son tableau\u00A0: celui d'un arrêt, ou les départs autour d'un lieu enregistré. La liste et ses boutons sont ceux de l'écran {favourites}.",
  'help.start.search.term': 'La recherche',
  'help.start.search.text':
    "Le bouton «\u00A0{search}\u00A0», sous «\u00A0{nearby}\u00A0», ouvre la recherche d'un arrêt, avec ou sans favori.",
  'help.start.house.term': 'Y revenir',
  'help.start.house.text':
    "Le bouton «\u00A0{start}\u00A0» (la maison), au début de l'en-tête du tableau autour de vous et du tableau d'un arrêt ouvert depuis la page d'accueil, y ramène. Le retour du téléphone remonte d'écran en écran jusqu'à elle\u00A0; depuis elle, il ferme l'app, comme depuis le tableau affiché à l'ouverture.",

  'help.nearby.title': 'Le tableau autour de vous',
  'help.nearby.lead':
    "Chaque rangée est une ligne dans une direction, au départ de l'arrêt proche où le prochain départ que vous pouvez attraper est le plus tôt\u00A0; à égalité, le plus proche.",
  'help.nearby.header.term': "L'en-tête",
  'help.nearby.header.text':
    "Dans l'ordre\u00A0: «\u00A0{start}\u00A0» (la maison), qui ouvre la page d'accueil\u00A0; la fraîcheur des données, à toucher pour actualiser\u00A0; le choix «\u00A0{byLine}\u00A0» ou «\u00A0{byStop}\u00A0»\u00A0; «\u00A0{search}\u00A0» (la loupe)\u00A0; «\u00A0{menu}\u00A0».",
  'help.nearby.view.term': '{byLine}, {byStop}',
  'help.nearby.view.text':
    '«\u00A0{byLine}\u00A0» trie les rangées par prochain départ. «\u00A0{byStop}\u00A0» les regroupe sous chaque arrêt. Votre choix est gardé sur le téléphone.',
  'help.nearby.notice.term': "La ligne d'indication",
  'help.nearby.notice.text':
    "Sous l'en-tête, elle rappelle ce qui change le tableau\u00A0: les modes et les lignes masqués, ou une position imprécise de plus de {accuracy}\u00A0m.",
  'help.nearby.hide.term': 'Masquer une ligne',
  'help.nearby.hide.text':
    "Glissez sa rangée vers la gauche ou la droite\u00A0: «\u00A0{drag}\u00A0» apparaît dessous. Au-delà de la moitié de la rangée, relâchez\u00A0: la ligne est masquée dans toutes ses directions. Un glissement qui commence au bord de l'écran reste le retour du téléphone.",
  'help.nearby.hideWithoutSwipe.term': 'Sans glisser',
  'help.nearby.hideWithoutSwipe.text':
    "Touchez le badge de la ligne, «\u00A0{actions}\u00A0» pour un lecteur d'écran\u00A0: un bandeau sous la rangée propose de la masquer.",
  'help.nearby.showAgain.term': 'La réafficher',
  'help.nearby.showAgain.text':
    "Dans {settings}, «\u00A0{lines}\u00A0». Le tableau d'un arrêt montre toujours toutes ses lignes.",
  'help.nearby.source.term': 'La source',
  'help.nearby.source.text': "En bas de la liste, la source des données. Tirez la liste vers le bas pour l'actualiser.",

  'help.row.title': readingRowTitle,
  'help.row.lead':
    "Le badge de la ligne, sa destination, l'arrêt, son quai, la distance à pied, puis jusqu'à {count} départs, et un de plus quand aucun d'eux ne peut être attrapé.",
  'help.row.badge.term': 'Le badge',
  'help.row.badge.text':
    'Le numéro de la ligne, sur sa couleur pour les TPG, sur la couleur du mode pour les autres. Sa forme dit le mode\u00A0: rond pour le bus et le bateau, arrondi pour le tram et le câble, carré pour le train.',
  'help.row.next.term': 'Le prochain départ',
  'help.row.next.text':
    'Dans la pastille\u00A0: le premier départ que vous pouvez encore attraper à pied. Sans temps réel, la pastille est seulement cerclée de gris.',
  'help.row.realTime.term': 'Temps réel ou horaire',
  'help.row.realTime.text':
    "Le petit signal sous l'heure\u00A0: elle vient du temps réel. En gris, sans signal\u00A0: l'heure de l'horaire, sans temps réel.",
  'help.row.now.term': '{now}',
  'help.row.now.text':
    "Le départ a lieu dans moins d'une minute. Au-delà de {clock}\u00A0min, l'heure d'horloge remplace les minutes.",
  'help.row.delay.term': 'Retard ou avance',
  'help.row.delay.text':
    "+2\u00A0: 2\u00A0minutes de retard sur l'horaire. −1\u00A0: 1\u00A0minute d'avance. L'heure affichée en tient déjà compte.",
  'help.row.cancelled.term': '{cancelled}',
  'help.row.cancelled.text': "Barré\u00A0: ce départ n'aura pas lieu. Il ne compte jamais comme prochain départ.",
  'help.row.departed.term': '{departed}',
  'help.row.departed.text':
    'Le départ qui vient de partir, il y a moins de {minutes}\u00A0min, reste avant les heures pour vous situer.',
  'help.row.tooLate.term': 'Trop tard à pied',
  'help.row.tooLate.text':
    "Plus petit et pâle\u00A0: à pied, vous ne l'attraperez plus. Le marcheur sépare ces départs des suivants et donne le temps de marche.",
  'help.row.notes.term': 'Autre destination, autre quai',
  'help.row.notes.text':
    "Une flèche\u00A0: ce départ va ailleurs que la destination de la rangée. Une lettre ou un numéro encadré\u00A0: il part d'un autre quai, ou d'une autre voie. La ligne de note sous la destination le dit en clair.",
  'help.row.otherStops.term': 'Les autres arrêts',
  'help.row.otherStops.text':
    "«\u00A0+1\u00A0»\u00A0: la même ligne part aussi d'autres arrêts proches, dans la même direction. Touchez-le pour voir chacun, «\u00A0{also}\u00A0» son nom, avec sa distance et ses heures.",
  'help.row.open.term': 'Tous ses départs',
  'help.row.open.text': `Touchez la rangée, hors de ses boutons\u00A0: elle réagit sous le doigt, puis l'écran de la ligne s'ouvre. Voir «\u00A0${lineTitle}\u00A0».`,
  'help.sample.times.name': "les heures d'une rangée",
  'help.sample.times.next': "Le prochain départ que vous pouvez attraper, en temps réel, avec 2\u00A0min d'avance.",
  'help.sample.times.now': "«\u00A0{now}\u00A0»\u00A0: le départ a lieu dans moins d'une minute.",
  'help.sample.times.delayed': 'Un départ suivant, avec 3\u00A0min de retard.',
  'help.sample.times.timetabled': "En gris, sans signal\u00A0: l'heure de l'horaire.",
  'help.sample.times.tooLate': 'Trop tard à pied\u00A0: le marcheur donne le temps de marche.',
  'help.sample.times.cancelled': "Barré\u00A0: ce départ n'aura pas lieu.",
  'help.sample.times.departed': 'Le départ qui vient de partir.',

  'help.line.title': lineTitle,
  'help.line.lead':
    "Toucher une rangée du tableau ouvre l'écran de sa ligne\u00A0: tous ses départs de l'heure dans cette direction, un par rangée.",
  'help.line.row.term': 'Une rangée',
  'help.line.row.text':
    "L'arrêt d'abord, son quai, sa distance à pied quand le tableau est autour de vous, puis l'heure, avec les mêmes signes que sur le tableau. La destination n'est répétée que si ce départ va ailleurs que la destination du titre.",
  'help.line.stops.term': 'Quels arrêts',
  'help.line.stops.text':
    "Depuis la vue «\u00A0{byLine}\u00A0»\u00A0: tous les arrêts proches de la rangée, ceux de «\u00A0+1\u00A0» compris, dans l'ordre des heures. Depuis la vue «\u00A0{byStop}\u00A0» ou le tableau d'un arrêt\u00A0: cet arrêt seulement.",
  'help.line.fresh.term': 'La fraîcheur',
  'help.line.fresh.text':
    "Ce sont les départs du tableau, à la même fraîcheur\u00A0: l'écran se met à jour avec lui. Touchez la fraîcheur, sous le titre, ou tirez la liste vers le bas pour actualiser.",
  'help.line.end.term': '{end}',
  'help.line.end.text':
    "À la fin de la liste quand elle est complète pour l'heure et que les données sont à jour. Sans cette mention, d'autres départs peuvent encore s'ajouter.",
  'help.line.back.term': 'Le retour',
  'help.line.back.text': '«\u00A0{back}\u00A0» ramène au tableau, sur la rangée quittée.',
  'help.sample.line.name': "l'écran d'une ligne",
  'help.sample.line.header':
    'En tête\u00A0: «\u00A0{back}\u00A0», le badge, la direction, puis le mode, la ligne et la fraîcheur des données, à toucher pour actualiser.',
  'help.sample.line.rows':
    "Dessous, un départ par rangée\u00A0: l'arrêt, puis l'heure\u00A0; le prochain que vous pouvez attraper est mis en avant.",

  'help.freshness.title': 'Fraîcheur et mise à jour',
  'help.freshness.lead':
    "Le tableau se met à jour tout seul toutes les {seconds}\u00A0s tant que l'app est visible, et dès qu'elle le redevient. Touchez la fraîcheur, ou tirez la liste vers le bas, pour actualiser.",
  'help.freshness.live.term': '{live}',
  'help.freshness.live.text': 'Les données ont moins de {minutes}\u00A0min et la dernière mise à jour a réussi.',
  'help.freshness.upToDate.term': '{upToDate}',
  'help.freshness.upToDate.text':
    "Moins de {minutes}\u00A0min, mais la dernière mise à jour n'est pas encore arrivée, ou a échoué\u00A0: un bandeau le dit.",
  'help.freshness.stale.term': '{stale}',
  'help.freshness.stale.text':
    "Plus de {minutes}\u00A0min sans mise à jour\u00A0: la fraîcheur donne l'âge des données, et sur le tableau autour de vous, «\u00A0{stale}\u00A0» prend un fond sable.",
  'help.freshness.banner.term': 'Le bandeau',
  'help.freshness.banner.text':
    'Quand une mise à jour échoue, le dernier tableau reste affiché et un bandeau dit pourquoi\u00A0: {offline}, {serverUnreachable}, {providerDown}, {serverError} ou {stopIndexLoading}. Touchez-le pour réessayer. Quand le quota de données est atteint, il dit vers quelle heure les départs reviennent, tout seuls.',
  'help.freshness.offline.term': 'Sans réseau',
  'help.freshness.offline.text':
    "À l'ouverture, le dernier tableau gardé s'affiche tout de suite avec son âge, puis il est remplacé dès que des données arrivent. Le tableau du favori sur lequel l'app rouvre est gardé lui aussi.",
  'help.sample.ages.name': 'la fraîcheur des données',
  'help.sample.ages.live': 'Moins de {minutes}\u00A0min, et la dernière mise à jour a réussi.',
  'help.sample.ages.upToDate':
    "Moins de {minutes}\u00A0min, mais la dernière mise à jour n'est pas encore arrivée, ou a échoué.",
  'help.sample.ages.stale': 'Plus de {minutes}\u00A0min sans mise à jour.',
  'help.sample.row.name': 'une rangée du tableau',
  'help.sample.row.badge':
    'À gauche, le badge\u00A0: le numéro de la ligne, dans la couleur de la ligne ou de son mode.',
  'help.sample.row.direction': "À côté du badge, la direction, puis l'arrêt et la marche jusqu'à lui.",
  'help.sample.row.times':
    'À droite, ou dessous si la place manque, les prochains départs\u00A0; le premier que vous pouvez attraper est mis en avant.',
  'help.sample.stopGroup.name': 'un arrêt de la vue «\u00A0{byStop}\u00A0»',
  'help.sample.stopGroup.header': "En tête, le nom de l'arrêt, ses modes et la marche jusqu'à lui.",
  'help.sample.stopGroup.star': "À droite, le bouton «\u00A0{favourite}\u00A0» (l'étoile), pleine pour un favori.",
  'help.sample.stopGroup.rows': 'Dessous, les lignes qui partent de cet arrêt.',
  'help.sample.nearbyHeader.name': "l'en-tête du tableau autour de vous",
  'help.sample.nearbyHeader.start': "«\u00A0{start}\u00A0» (la maison) ouvre la page d'accueil.",
  'help.sample.nearbyHeader.age': 'La fraîcheur des données, à toucher pour actualiser.',
  'help.sample.nearbyHeader.view': '«\u00A0{byLine}\u00A0» et «\u00A0{byStop}\u00A0» changent la vue.',
  'help.sample.nearbyHeader.search': '«\u00A0{search}\u00A0» (la loupe) ouvre la recherche.',
  'help.sample.nearbyHeader.menu': '«\u00A0{menu}\u00A0» ouvre le menu.',
  'help.sample.lineActions.name': "les actions d'une ligne",
  'help.sample.lineActions.badge':
    "Le badge, «\u00A0{actions}\u00A0» pour un lecteur d'écran, ouvre un bandeau sous la rangée.",
  'help.sample.lineActions.hide': 'Son bouton «\u00A0{hide}\u00A0» la masque, dans toutes ses directions.',
  'help.sample.stopHeader.name': "l'en-tête du tableau d'un arrêt",
  'help.sample.stopHeader.lead':
    "«\u00A0{start}\u00A0» (la maison), ou «\u00A0{back}\u00A0» selon l'écran d'où vous venez.",
  'help.sample.stopHeader.title':
    "Le nom de l'arrêt, sa localité et la fraîcheur des données, à toucher pour actualiser.",
  'help.sample.stopHeader.star': "«\u00A0{favourite}\u00A0» (l'étoile) ajoute l'arrêt à vos favoris ou l'en retire.",
  'help.sample.stopHeader.end': "«\u00A0{search}\u00A0» (la loupe) et «\u00A0{menu}\u00A0» terminent l'en-tête.",
  'help.sample.searchResult.name': 'un résultat de la recherche',
  'help.sample.searchResult.open':
    "Le nom de l'arrêt, sa localité et ses modes\u00A0; toucher la rangée ouvre son tableau.",
  'help.sample.searchResult.star': "À droite, «\u00A0{favourite}\u00A0» (l'étoile).",
  'help.sample.start.name': "le haut de la page d'accueil",
  'help.sample.start.nearby': '«\u00A0{nearby}\u00A0» ouvre le tableau autour de vous.',
  'help.sample.start.search': "«\u00A0{search}\u00A0» ouvre la recherche d'un arrêt.",
  'help.sample.start.favourite': 'Dessous, vos favoris\u00A0; toucher un favori ouvre son tableau.',
  'help.sample.favouritesEditing.name': 'la liste en mode «\u00A0{edit}\u00A0»',
  'help.sample.favouritesEditing.move':
    "«\u00A0{moveUp}\u00A0» et «\u00A0{moveDown}\u00A0» (les flèches) changent la place d'un favori\u00A0; le premier n'a pas «\u00A0{moveUp}\u00A0», le dernier pas «\u00A0{moveDown}\u00A0».",
  'help.sample.favouritesEditing.remove': "«\u00A0{remove}\u00A0» (la croix) l'enlève de la liste.",
  'help.sample.favouritesEditing.undo': '«\u00A0{undo}\u00A0» le remet à sa place.',
  'help.sample.menu.name': 'le menu ouvert sur {settings}',
  'help.sample.menu.entries': "Ses {count} entrées\u00A0; celle de l'écran ouvert est mise en évidence.",
  'help.sample.settings.name': 'les réglages de {settings}',
  'help.sample.settings.modes':
    "Touchez un mode pour le masquer ou l'afficher\u00A0; le dernier mode affiché le reste.",
  'help.sample.settings.lines': '«\u00A0{show}\u00A0» réaffiche une ligne masquée.',
  'help.sample.banner.name': "un bandeau d'échec",
  'help.sample.banner.text': "Il dit ce qui a échoué et l'âge du tableau affiché.",
  'help.sample.banner.retry': 'Toucher le bandeau réessaie.',
  'help.sample.states.name': "deux cartes d'état",
  'help.sample.states.cards':
    "Ces cartes d'état disent ce qui se passe et, quand c'est possible, proposent quoi faire.",

  'help.byStop.title': 'La vue par arrêt',
  'help.byStop.lead':
    'Les mêmes départs, regroupés sous chaque arrêt, du plus proche au plus loin\u00A0: une ligne qui part de plusieurs arrêts a une rangée sous chacun, avec ses propres heures.',
  'help.byStop.header.term': "L'en-tête d'un arrêt",
  'help.byStop.header.text':
    "Le nom de l'arrêt, sa distance à pied et les modes qu'il dessert. Son bouton «\u00A0{favourite}\u00A0» (l'étoile) le garde en favori. Sous lui, ses rangées ne répètent pas son nom.",
  'help.byStop.empty.term': '{empty}',
  'help.byStop.empty.text': "L'arrêt est proche, mais rien n'en part dans l'heure, parmi les modes affichés.",
  'help.byStop.onlyHidden.term': '{onlyHidden}',
  'help.byStop.onlyHidden.text': "Les départs de l'heure à cet arrêt sont tous de lignes masquées.",

  'help.map.title': 'La carte',
  'help.map.lead':
    "Sur le tableau autour de vous, une carte montre votre position et les arrêts alentour. Elle ne s'affiche que si vous la demandez, et toujours après les départs.",
  'help.map.show.term': "L'afficher, la masquer",
  'help.map.show.text':
    "Le bouton rond en bas à droite du tableau l'affiche sous l'en-tête, ou à gauche des départs quand l'écran est assez large, ou la masque. Ce choix est gardé sur le téléphone. La liste finit par une marge\u00A0: tout en bas, le dernier départ passe au-dessus du bouton.",
  'help.map.move.term': 'La parcourir',
  'help.map.move.text':
    'Faites-la glisser, pincez pour zoomer. De trop loin, «\u00A0{zoomHint}\u00A0» remplace les arrêts.',
  'help.map.follow.term': 'Elle vous suit',
  'help.map.follow.text':
    "Le bouton en bas à droite de la carte le montre\u00A0: avec un rond plein, la carte avance avec vous. Déplacez-la ou zoomez\u00A0: le rond s'efface et elle reste où vous l'avez mise. Touchez le bouton\u00A0: elle revient sur vous et vous suit de nouveau. Touchez-le encore\u00A0: elle reprend son cadrage de départ. Autour d'un lieu, elle ne bouge pas avec vous, et le bouton la ramène sur le lieu.",
  'help.map.heading.term': 'Votre direction',
  'help.map.heading.text':
    "Sur iPhone, votre position n'a pas de pointe\u00A0: le téléphone demanderait son accord presque à chaque ouverture. Tout le reste de la carte fonctionne.",
  'help.map.stops.term': 'Les arrêts',
  'help.map.stops.text':
    "Tous les arrêts de la vue sont dessinés, ceux de votre tableau par-dessus\u00A0; les arrêts des seuls modes masqués dans {settings} n'y sont pas. Touchez un arrêt\u00A0: son tableau s'ouvre, et le retour ramène à la carte telle que vous l'avez laissée.",
  'help.map.failures.term': 'Quand elle manque',
  'help.map.failures.text':
    "«\u00A0{incomplete}\u00A0»\u00A0: des morceaux manquent\u00A0; touchez pour réessayer. Quand elle ne peut pas s'afficher du tout, une ligne à sa place le dit\u00A0: carte indisponible, avec ou sans réseau, téléphone qui ne peut pas la dessiner, ou région non couverte. Quand ses arrêts n'ont pas pu être chargés, elle le dit aussi. Avec un grand texte sur un petit écran, la place manque\u00A0: elle ne s'affiche pas, les départs passent d'abord. Les départs ne dépendent jamais d'elle.",
  'help.map.reader.term': "Lecteur d'écran et clavier",
  'help.map.reader.text':
    "La carte ne leur est pas proposée, ni ses boutons. Le tableau, les lieux enregistrés et l'écran d'une ligne donnent les mêmes départs.",
  'help.map.credit.term': '{attribution}',
  'help.map.credit.text':
    "Au bas de la carte\u00A0: son fond vient d'OpenStreetMap. Ses noms de rues gardent la même taille, quelle que soit la taille du texte du téléphone.",
  'help.sample.legend.name': 'les signes de la carte',
  'help.sample.legend.platform': 'Un quai, par sa lettre ou son numéro.',
  'help.sample.legend.stop': "Un arrêt sans quais à écrire\u00A0: l'icône de son mode.",
  'help.sample.legend.stacked': 'Un arrêt aux quais trop serrés pour être écrits\u00A0: zoomez pour les voir.',
  'help.sample.legend.rider': 'Votre position.',
  'help.sample.legend.heading': 'La pointe\u00A0: la direction vers laquelle le téléphone est tourné.',
  'help.sample.legend.accuracy': 'Le cercle\u00A0: la précision de votre position.',
  'help.sample.legend.place': 'Le lieu choisi ou enregistré, à la place de votre position.',
  'help.sample.legend.candidate': 'La mire\u00A0: le point visé quand vous déplacez la carte.',

  'help.places.title': 'Un lieu choisi ou enregistré',
  'help.places.lead':
    "Le tableau peut montrer les départs autour d'un autre endroit que vous\u00A0: un point visé sur la carte, ou un lieu enregistré dans vos favoris.",
  'help.places.choose.term': 'Choisir un point',
  'help.places.choose.text':
    "Déplacez la carte\u00A0: la mire marque son centre et «\u00A0{here}\u00A0» apparaît. Touchez-le\u00A0: le tableau passe autour de ce point. Sans position, les cartes d'état proposent «\u00A0{chooseOnMap}\u00A0».",
  'help.places.board.term': 'Son tableau',
  'help.places.board.text':
    "Les distances partent de ce lieu, et aucun départ n'est dit «\u00A0{tooLate}\u00A0»\u00A0: vous n'y êtes pas. Tant qu'il est affiché, votre position n'est pas cherchée. L'écran d'une ligne ouvert depuis ce tableau le rappelle sous son titre.",
  'help.places.unsaved.term': 'Un lieu non enregistré',
  'help.places.unsaved.text':
    "Il n'est gardé nulle part. Si l'app reste plus de {minutes}\u00A0min en arrière-plan, le tableau revient autour de vous, et le dit.",
  'help.places.save.term': "L'enregistrer",
  'help.places.save.text':
    "«\u00A0{save}\u00A0», dans le bandeau du lieu, l'ajoute à la fin de vos favoris. Il est nommé d'après l'arrêt le plus proche, ou «\u00A0{generic}\u00A0» si aucun n'est à moins de {radius}\u00A0m.",
  'help.places.rename.term': '{rename}',
  'help.places.rename.text':
    "En mode «\u00A0{edit}\u00A0», le crayon ouvre son nom\u00A0: {max} caractères au plus. Un nom vide redonne le nom d'origine.",
  'help.places.position.term': '{savePosition}',
  'help.places.position.text':
    "À la fin de la liste du tableau autour de vous, ou sur sa carte d'état, et dans le menu sous «\u00A0{menuEntry}\u00A0»\u00A0: garde l'endroit où vous êtes comme lieu, sans quitter le tableau. Si la position est imprécise de plus de {accuracy}\u00A0m, l'app demande de confirmer.",
  'help.places.area.term': 'La région couverte',
  'help.places.area.text':
    'La carte et les lieux valent pour la Suisse et ses abords\u00A0; ailleurs, ils ne sont pas proposés.',
  'help.sample.band.name': "le bandeau d'un lieu",
  'help.sample.band.place':
    "L'épingle et le nom du lieu\u00A0; dessous, le rappel que ces départs ne sont pas autour de vous.",
  'help.sample.band.save': "«\u00A0{save}\u00A0» (l'épingle avec un plus) le garde dans vos favoris.",
  'help.sample.band.back': '«\u00A0{back}\u00A0» revient au tableau autour de vous.',
  'help.sample.place.name': 'un lieu dans les favoris, en mode «\u00A0{edit}\u00A0»',
  'help.sample.place.open':
    "L'épingle distingue un lieu d'un arrêt\u00A0; le toucher ouvre les départs autour de lui, sans chercher votre position.",
  'help.sample.place.home': 'Maison',
  'help.sample.place.rename': '«\u00A0{rename}\u00A0» (le crayon) change son nom.',

  'help.stop.title': "Le tableau d'un arrêt",
  'help.stop.lead':
    "Tous les départs d'un seul arrêt, sans distance à pied puisque vous n'y êtes peut-être pas. Il montre toujours tous les modes et toutes les lignes.",
  'help.stop.leading.term': 'Le début de son en-tête',
  'help.stop.leading.text':
    "Ouvert depuis la page d'accueil, ou à l'ouverture de l'app, il commence par «\u00A0{start}\u00A0» (la maison), qui ramène à la page d'accueil. Ouvert depuis {favourites} ou la recherche, il commence par «\u00A0{back}\u00A0»\u00A0; depuis {favourites}, «\u00A0{start}\u00A0» suit le nom de l'arrêt.",
  'help.stop.name.term': 'Le nom',
  'help.stop.name.text':
    "Le nom de l'arrêt, puis sa commune et sa fraîcheur. Touchez la ligne de la commune et de la fraîcheur pour actualiser.",
  'help.stop.star.term': "«\u00A0{favourite}\u00A0» (l'étoile)",
  'help.stop.star.text': "Garde l'arrêt en favori, ou le retire. Un lecteur d'écran l'annonce suivi du nom de l'arrêt.",
  'help.stop.removed.term': '{removed}',
  'help.stop.removed.text': "L'arrêt n'est plus dans la liste officielle des arrêts\u00A0; son tableau ne répond plus.",

  'help.search.title': 'La recherche',
  'help.search.lead': "Pour un arrêt loin de vous, ou quand la position n'est pas disponible.",
  'help.search.field.term': 'Le champ',
  'help.search.field.text':
    "Tapez au moins {letters} lettres du nom de l'arrêt ou de la commune. Les accents et les majuscules ne comptent pas\u00A0; le début des mots suffit.",
  'help.search.order.term': "L'ordre",
  'help.search.order.text':
    "D'abord les arrêts dont un mot commence par ce que vous tapez, les plus proches de vous, ou du lieu affiché, en premier quand cette position est connue.",
  'help.search.result.term': 'Un résultat',
  'help.search.result.text':
    "Le nom de l'arrêt, sa commune et ses modes. Touchez-le pour ouvrir son tableau. Son bouton «\u00A0{favourite}\u00A0» (l'étoile) le garde en favori sans l'ouvrir.",

  'help.favourites.title': 'Les favoris',
  'help.favourites.lead':
    "Un favori est un arrêt, ou un lieu enregistré, gardé sur ce téléphone, dans votre ordre\u00A0; un nouveau favori va à la fin. La même liste est sur la page d'accueil et dans l'écran {favourites}.",
  'help.favourites.add.term': 'Garder un arrêt',
  'help.favourites.add.text':
    "Touchez son bouton «\u00A0{favourite}\u00A0» (l'étoile)\u00A0: sur son tableau, dans la recherche ou dans la vue par arrêt.",
  'help.favourites.edit.term': '{edit}',
  'help.favourites.edit.text': 'Affiche pour chaque favori les boutons qui le montent, le descendent ou le retirent.',
  'help.favourites.undo.term': '{undo}',
  'help.favourites.undo.text':
    "Après un retrait, remet le favori à sa place, tant que vous ne faites rien d'autre dans la liste et restez sur l'écran.",
  'help.favourites.removed.term': '{removed}',
  'help.favourites.removed.text':
    "Cet arrêt n'est plus dans la liste officielle des arrêts. Il reste dans vos favoris jusqu'à ce que vous le retiriez.",
  'help.favourites.reopen.term': 'À la prochaine ouverture',
  'help.favourites.reopen.text':
    "Si le dernier tableau vu était celui d'un favori, arrêt ou lieu, et qu'il a répondu, l'app rouvre sur lui, sans demander votre position.",

  'help.menu.title': 'Le menu',
  'help.menu.lead':
    'Le dernier bouton de chaque en-tête, «\u00A0{menu}\u00A0», ouvre le menu\u00A0: {start}, {favourites}, {settings}, {help} et {about}.',
  'help.menu.savePosition.term': '{savePosition}',
  'help.menu.savePosition.text':
    'Une entrée de plus, après {favourites}, sur le tableau autour de vous seulement, quand votre position est connue\u00A0: elle la garde comme lieu dans vos favoris.',
  'help.menu.close.term': 'Le fermer',
  'help.menu.close.text':
    "Par le bouton «\u00A0{menu}\u00A0», devenu une croix, par le retour du téléphone ou par la touche Échap. Le retour depuis un écran du menu ramène à l'écran d'où vous l'avez ouvert\u00A0; depuis la page d'accueil, il ferme l'app.",
  'help.menu.activation.term': "Avant l'activation",
  'help.menu.activation.text': "Seuls {help} et {about} peuvent s'ouvrir.",

  'help.settings.title': 'Les paramètres',
  'help.settings.lead':
    "Ces choix valent pour le tableau autour de vous ou autour d'un lieu\u00A0; le tableau d'un arrêt montre toujours tout. Ils sont gardés sur le téléphone.",
  'help.settings.modes.term': '{modes}',
  'help.settings.modes.text':
    "Touchez un mode pour le masquer ou l'afficher\u00A0; au moins un reste affiché. Quand un tableau vide vient d'un mode masqué, sa carte d'état propose «\u00A0{showAllModes}\u00A0».",
  'help.settings.lines.term': '{lines}',
  'help.settings.lines.text': 'Chaque ligne masquée, avec «\u00A0{show}\u00A0» pour la réafficher.',
  'help.settings.notKept.term': 'Un choix qui ne peut pas être gardé',
  'help.settings.notKept.text':
    'Si le téléphone ne peut pas enregistrer un changement, un message le dit. Un choix de modes ou de vue vaut alors pour cette fois.',

  'help.states.title': "Les cartes d'état",
  'help.states.lead':
    "Quand il n'y a pas de tableau à montrer, une carte d'état dit ce qui se passe et ce que vous pouvez faire. Quand des modes sont masqués, celles d'un tableau vide le disent dans leur titre et proposent «\u00A0{showAllModes}\u00A0».",
  'help.states.notActivated': `Pour utiliser l'app, il faut un lien d'activation personnel. Collez-le dans le champ «\u00A0{field}\u00A0», scannez son code QR avec «\u00A0{scan}\u00A0» si ce téléphone le propose, ou ouvrez-le sur ce téléphone. Sur iPhone, un lien n'ouvre jamais l'app de l'écran d'accueil\u00A0: voir «\u00A0${homeScreenTitle}\u00A0». «\u00A0{refused}\u00A0» apparaît quand notre serveur n'accepte pas, ou plus, votre activation\u00A0: il faut alors un autre lien.`,
  'help.states.locating':
    "La recherche de votre position, puis le chargement\u00A0: les étapes «\u00A0{position}\u00A0» et «\u00A0{departures}\u00A0» se cochent l'une après l'autre.",
  'help.states.loading': "Les départs se chargent, autour de vous ou à l'arrêt choisi.",
  'help.states.locationDenied':
    "Cherchez un arrêt par son nom, ou autorisez la position dans les réglages du téléphone, puis «\u00A0{retry}\u00A0». «\u00A0{chooseOnMap}\u00A0» montre les départs autour d'un point de la carte.",
  'help.states.noFix':
    '«\u00A0{retry}\u00A0», cherchez un arrêt, ou «\u00A0{chooseOnMap}\u00A0». Vérifiez que la localisation est activée.',
  'help.states.noStopNearby':
    'Les cercles montrent la zone cherchée. Élargissez-la à {wider}\u00A0m, puis à {widest}\u00A0m, ou cherchez un arrêt.',
  'help.states.emptyBoard':
    "Des arrêts sont proches, mais rien ne part dans l'heure. Le tableau se met à jour tout seul.",
  'help.states.allLinesHidden':
    "Les départs de l'heure sont tous de lignes masquées. «\u00A0{showLines}\u00A0» les réaffiche.",
  'help.states.offline': 'Pas de réseau, et aucun tableau gardé. Les départs reviennent avec le réseau.',
  'help.states.serverUnreachable':
    'Le téléphone semble connecté, mais notre serveur ne répond pas. «\u00A0{retry}\u00A0» relance la demande.',
  'help.states.providerDown': "Le service des horaires suisses ne répond pas\u00A0; l'app, elle, fonctionne.",
  'help.states.stopIndexLoading': 'Le serveur recharge la liste des arrêts. Réessayez dans un instant.',
  'help.states.serverError': 'Une erreur de notre côté. Réessayez dans un instant.',
  'help.states.internalError':
    "Le problème vient de l'app elle-même. «\u00A0{retry}\u00A0» affiche l'écran à nouveau\u00A0; s'il échoue encore, passez par «\u00A0{home}\u00A0» ou «\u00A0{reload}\u00A0».",
  'help.states.quota':
    "Le budget de données partagé est épuisé. La carte d'état dit vers quelle heure il revient, et le tableau revient tout seul.",
  'help.states.emptyStopBoard': "Rien ne part de cet arrêt dans l'heure. Le tableau se met à jour tout seul.",
  'help.states.stopNotFound': "L'arrêt choisi n'est plus dans la liste officielle. Cherchez-le à nouveau.",
  'help.states.lineEmpty':
    "Sur l'écran d'une ligne\u00A0: elle n'a plus de départ dans l'heure, dans cette direction. «\u00A0{back}\u00A0» ramène au tableau.",
  'help.states.searchNoResult': 'Essayez un autre nom, ou seulement le début du nom.',
  'help.states.searchFailed': "La recherche n'a pas pu se faire. «\u00A0{retry}\u00A0» la relance.",
  'help.states.favouritesEmpty':
    "Vous n'avez pas encore de favori. Touchez le bouton «\u00A0{favourite}\u00A0» (l'étoile) d'un arrêt pour le garder, ou cherchez-en un.",

  'help.homeScreen.title': homeScreenTitle,
  'help.homeScreen.lead':
    "Ajoutée à l'écran d'accueil, l'app s'ouvre d'un toucher, dans sa propre fenêtre, et même sans réseau.",
  'help.homeScreen.firefox.term': 'Avec Firefox, sur Android',
  'help.homeScreen.firefox.text':
    "Touchez ⋮, puis «\u00A0Plus\u00A0», puis «\u00A0Ajouter l'application à l'écran d'accueil\u00A0».",
  'help.homeScreen.chrome.term': 'Avec Chrome, sur Android',
  'help.homeScreen.chrome.text':
    "Touchez ⋮, puis «\u00A0Installer\u00A0» (ou «\u00A0Ajouter à l'écran d'accueil\u00A0»).",
  'help.homeScreen.safari.term': 'Avec Safari, sur iPhone',
  'help.homeScreen.safari.text':
    "Touchez ⋯, puis «\u00A0Partager\u00A0», puis «\u00A0Sur l'écran d'accueil\u00A0» (s'il n'y est pas, touchez «\u00A0Modifier les actions\u00A0»). Laissez «\u00A0Ouvrir comme app web\u00A0» activé, puis touchez «\u00A0Ajouter\u00A0».",
  'help.homeScreen.same.term': 'Sur Android, la même app',
  'help.homeScreen.same.text':
    "L'icône et la page du navigateur sont la même app\u00A0: l'activation, les favoris, les lieux et les réglages sont les mêmes des deux côtés.",
  'help.homeScreen.apart.term': 'Sur iPhone, deux apps séparées',
  'help.homeScreen.apart.text':
    "L'app de l'écran d'accueil et Safari gardent leurs données à part. L'app de l'écran d'accueil s'active donc de son côté, et commence sans les favoris, les lieux ni les réglages de Safari.",
  'help.homeScreen.link.term': "Activer l'app sur iPhone",
  'help.homeScreen.link.text':
    "Un lien touché dans un message, ou un code QR lu avec l'appareil photo de l'iPhone, s'ouvre toujours dans Safari. Pour activer l'app de l'écran d'accueil, ouvrez-la, puis collez-y votre lien ou touchez «\u00A0{scan}\u00A0».",
  'help.homeScreen.erased.term': 'Dans Safari, sans icône',
  'help.homeScreen.erased.text':
    "Après sept jours d'utilisation de Safari sans y rouvrir l'app, Safari efface ce qu'elle y garde, l'activation comprise. L'app de l'écran d'accueil n'est pas concernée.",
  'help.homeScreen.back.term': 'Revenir en arrière, sur iPhone',
  'help.homeScreen.back.text':
    "Dans l'app de l'écran d'accueil, touchez la flèche ou la maison au début de l'en-tête. Le menu se ferme par sa croix.",
  'help.homeScreen.askedAgain.term': "Les questions de l'iPhone",
  'help.homeScreen.askedAgain.text':
    "La caméra ne sert que quand vous scannez un code QR. L'iPhone peut alors vous redemander de l'autoriser, même si vous l'aviez déjà fait. Il peut aussi redemander la position de temps en temps. Si votre position reste approximative, activez «\u00A0Position exacte\u00A0» dans les réglages de l'iPhone.",
  'help.homeScreen.private.term': 'En navigation privée',
  'help.homeScreen.private.text':
    "Quel que soit le navigateur, rien n'est gardé une fois tous les onglets privés fermés\u00A0: ni l'activation, ni les favoris, ni les lieux, ni les réglages.",
  'help.homeScreen.offline.term': 'Sans réseau',
  'help.homeScreen.offline.text':
    "Après une première ouverture avec du réseau, l'app s'ouvre aussi sans réseau\u00A0: le dernier tableau reçu s'affiche avec son âge, et les écrans du menu s'ouvrent. La carte a besoin du réseau.",
  'help.homeScreen.keepData.term': 'Garder les données',
  'help.homeScreen.keepData.text':
    "Après le premier tableau, l'app demande une seule fois au téléphone de garder ses données\u00A0; Firefox pose alors une question. En répondant oui, vos favoris et vos réglages restent même quand le téléphone manque de place.",
  'help.homeScreen.updates.term': 'Les nouvelles versions',
  'help.homeScreen.updates.text': 'Elles arrivent toutes seules, avec un court message.',
  'help.sample.update.name': 'le message de mise à jour',
  'help.sample.update.sign': "Le cercle montre que l'app travaille.",
  'help.sample.update.end':
    "Quand la nouvelle version est prête, l'app se recharge\u00A0; sinon le message part et l'app garde sa version.",
  'help.sample.update.tap':
    "Si vous touchez l'écran dans la première seconde, la mise à jour attend la prochaine ouverture ou le prochain retour dans l'app.",

  'help.phone.title': 'Téléphone, vie privée, hors ligne',
  'help.phone.lead': "L'app suit les réglages du téléphone, sans réglage de son côté.",
  'help.phone.screenReader.term': "Lecteur d'écran",
  'help.phone.screenReader.text':
    "Chaque heure est lue en entier\u00A0: quand, temps réel ou horaire, retard, prochain départ. Un changement d'écran est annoncé une fois, pas à chaque mise à jour.",
  'help.phone.largeText.term': 'Grand texte',
  'help.phone.largeText.text':
    "Le texte suit la taille choisie dans le téléphone, jusqu'à 200\u00A0%. Les en-têtes passent alors sur deux lignes.",
  'help.phone.theme.term': 'Thème sombre',
  'help.phone.theme.text': "L'app suit le thème clair ou sombre du téléphone.",
  'help.phone.motion.term': 'Mouvements',
  'help.phone.motion.text':
    'Un départ qui part devient «\u00A0{departed}\u00A0» avec un court mouvement, une rangée masquée glisse hors du tableau, et un trait balaie la liste quand des données fraîches arrivent après votre demande. Si le téléphone demande de réduire les animations, rien ne bouge.',
  'help.phone.privacy.term': 'Vie privée',
  'help.phone.privacy.text':
    "Votre position sert seulement à trouver les arrêts proches, le temps de la demande\u00A0; elle n'est ni gardée ni partagée. Vos favoris, lieux enregistrés et réglages restent sur ce téléphone.",
  'help.phone.offline.term': 'Hors ligne',
  'help.phone.offline.text':
    "Une fois l'app ouverte, {help} reste disponible sans réseau\u00A0: elle fait partie de l'app.",

  'help.about.title': 'À propos',
  'help.about.lead':
    "Qui a fait l'app, d'où viennent les données, sa version et les licences. Ses liens s'ouvrent hors de l'app, et seulement quand vous les touchez.",
} as const
