/* The app's words in the board's language (rev0.lang). The English text is the key:
   T("Sent {when}", { when: "today" }). Add the French of a new text to FR, or it stays
   English. SAID holds what a job or the board answers, read with T.said. */
var T = (function () {
  var FR = {
    "Home": "Accueil",
    "Search what waits on you": "Chercher ce qui vous attend",
    "The item": "L'élément",
    "(no title)": "(sans titre)",
    "All caught up": "Tout est à jour",
    "Back to the list": "Remettre dans la liste",
    "Back {when}": "De retour {when}",
    "CRM": "CRM",
    "Calendar": "Agenda",
    "Close": "Fermer",
    "From": "De",
    "More": "Plus",
    "Undo": "Annuler",
    "When": "Quand",
    "Clear the search": "Effacer la recherche",
    "Convert to": "Convertir en",
    "Could not read your apps: {why}": "Impossible de lire vos applications : {why}",
    "Done {when}": "Fait {when}",
    "Done": "Fait",
    "Done: {title}": "Fait : {title}",
    "Follow ups": "Relances",
    "Home could not load": "L'accueil n'a pas pu se charger",
    "Home, from {source}": "Accueil, depuis {source}",
    "Inbox": "Boîte de réception",
    "Invites": "Invitations",
    "Last read: {when}. Press to read now": "Dernière lecture : {when}. Appuyez pour lire maintenant",
    "Last reply {when}": "Dernière réponse {when}",
    "Later": "Plus tard",
    "Mail": "Mails",
    "Your turn": "À vous",
    "New things that wait on you show here by themselves.": "Ce qui vous attend s'affiche ici de lui-même.",
    "Not on this board: {apps}. Add them from Apps.": "Absentes de ce tableau : {apps}. Ajoutez-les depuis Applications.",
    "Connect": "Connecter",
    "Could not read {app} just now.": "Lecture impossible pour l'instant : {app}.",
    "Could not read {app} just now. Its lines are from {when}.": "Lecture impossible pour l'instant : {app}. Ses lignes datent de : {when}.",
    "Last read: {when}": "Dernière lecture : {when}",
    "Not everything could be read": "Tout n'a pas pu être lu",
    "Nothing waits on you in the rest.": "Rien ne vous attend dans le reste.",
    "Read at {time}": "Lu à {time}",
    "That was not kept: {why}": "Ce choix n'a pas été enregistré : {why}",
    "This list could not be read again. It is from {when}.": "Cette liste n'a pas pu être relue. Elle date de : {when}.",
    "{app} has not read anything yet.": "{app} n'a encore rien lu.",
    "{app} has trouble since {when}. Its lines may be old.": "{app} a un problème depuis {when}. Ses lignes peuvent être anciennes.",
    "{app} needs a new sign in since {when}. What came since is not here.": "{app} : il faut se reconnecter depuis {when}. Ce qui est arrivé depuis n'est pas ici.",
    "{app} has more than {n} lines. Home reads {n} of them.": "{app} a plus de {n} lignes. Accueil en lit {n}.",
    "Open {app}": "Ouvrir {app}",
    "{shown} of {all}": "{shown} sur {all}",
    "Show {n} more": "En afficher {n} de plus",
    "yesterday": "hier",
    "No reply since {when}": "Sans réponse depuis {when}",
    "{app} is not connected yet": "{app} : pas encore de connexion",
    "Chats": "Discussions",
    "Messaging": "Messagerie",
    "Last message {when}": "Dernier message {when}",
    "Nothing done yet": "Rien de fait pour l'instant",
    "Nothing matches “{search}”": "Rien ne correspond à « {search} »",
    "Nothing reminded": "Aucun rappel",
    "Open beside": "Ouvrir à côté",
    "Open in its app": "Ouvrir dans son application",
    "Press E on an item when you dealt with it.": "Appuyez sur E sur un élément une fois traité.",
    "Press H on an item to bring it back tomorrow.": "Appuyez sur H sur un élément pour le revoir demain.",
    "Read your apps now": "Lire vos applications maintenant",
    "Reading your apps": "Lecture de vos applications",
    "Remind me tomorrow": "Me le rappeler demain",
    "Reminded": "Rappels",
    "Something went wrong.": "Une erreur s'est produite.",
    "Starts {when}": "Commence {when}",
    "Tickets": "Tickets",
    "Today": "Aujourd'hui",
    "Try again": "Réessayer",
    "Unread mail, invites, follow ups, issues, chats and tickets waiting on you, in one list.": "Mails non lus, invitations, relances, issues, discussions et tickets qui vous attendent, dans une seule liste.",
    "What waits on you shows here": "Ce qui vous attend s'affiche ici",
    "Lead": "Prospect",
    "Qualified": "Qualifié",
    "Proposal": "Proposition",
    "{stage}, no reply for {days} days": "{stage}, sans réponse depuis {days} jours",
    "State: {state}": "État : {state}",
  };

  var SAID = {
    "no connection is picked for the {role} role yet: connect one in Connections, or pick one in the {noun}'s menu":
      "aucune connexion n'est encore choisie pour le rôle {role} : ajoutez-en une dans Connexions, ou choisissez-en une dans le menu de l'application",
  };

  var french = typeof rev0 !== "undefined" && rev0.lang === "fr";

  function known(book, key) { return Object.prototype.hasOwnProperty.call(book, key); }

  function fill(text, vars) {
    return text.replace(/\{(\w+)\}/g, function (hole, key) {
      return vars && vars[key] != null ? String(vars[key]) : hole;
    });
  }

  function T(text, vars) { return fill(french && known(FR, text) ? FR[text] : text, vars); }

  // "There is no room {id}." as a pattern that reads the id back out of the sentence.
  function read(pattern, text) {
    var keys = [];
    var source = pattern.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{(\w+)\}/g, function (hole, key) {
      keys.push(key);
      return "([\\s\\S]+?)";
    });
    var found = keys.length && text.match(new RegExp("^" + source + "$"));
    if (!found) return null;
    var vars = {};
    keys.forEach(function (key, i) { vars[key] = said(found[i + 1]); });
    return vars;
  }

  /** A text the app did not write itself: a job's answer, the board's refusal. */
  function said(text) {
    if (!french) return text;
    if (known(SAID, text)) return SAID[text];
    if (known(FR, text)) return FR[text];
    for (var pattern in SAID) {
      var vars = read(pattern, text);
      if (vars) return fill(SAID[pattern], vars);
    }
    return text;
  }

  T.fill = fill;
  T.said = said;
  T.lang = french ? "fr" : "en";
  T.locale = french ? "fr" : undefined; // undefined: the browser's own way to write dates

  // The words index.html holds, before the app draws any of yours.
  function page(root) {
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      var node = walker.currentNode;
      var text = node.data.trim().replace(/\s+/g, " ");
      if (known(FR, text)) node.data = node.data.replace(/\S[\s\S]*\S|\S/, function () { return FR[text]; });
    }
    root.querySelectorAll("[placeholder], [aria-label], [title]").forEach(function (el) {
      ["placeholder", "aria-label", "title"].forEach(function (name) {
        var value = el.getAttribute(name);
        if (value && known(FR, value)) el.setAttribute(name, FR[value]);
      });
    });
  }
  if (french) page(document.documentElement);

  return T;
})();
