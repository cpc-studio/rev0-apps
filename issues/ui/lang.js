/* The app's words in the board's language (rev0.lang). The English text is the key:
   T("Sent {when}", { when: "today" }). Add the French of a new text to FR, or it stays
   English. SAID holds what a job or the board answers, read with T.said. */
var T = (function () {
  var FR = {
    "It was created already, without what you changed since. Change it there, or send this one too.": "Elle est déjà créée, sans ce que vous avez changé depuis. Modifiez-la là-bas, ou envoyez aussi celle-ci.",
    "Try again": "Réessayer",
    "Creating...": "Création...",
    "Close": "Fermer",
    "Clear the search": "Effacer la recherche",
    "The board says: {why}": "Le tableau indique : {why}",
    "It could not be opened: {why}": "L'ouverture a échoué : {why}",
    "It is posted as you when you press Comment.":
      "Il est publié en votre nom quand vous appuyez sur Commenter.",
    "Something went wrong.": "Une erreur s'est produite.",
    "The connection is not available right now: {why}":
      "La connexion n'est pas disponible pour le moment : {why}",
    "The service took too long to answer. Try again in a moment.":
      "Le service a mis trop de temps à répondre. Réessayez dans un instant.",
    "No issues tool is connected to this app.": "Aucun outil d'issues n'est connecté à cette application.",
    "(no title)": "(sans titre)",
    "Write a comment": "Écrivez un commentaire",
    "Comment": "Commenter",
    "Read now": "Lire maintenant",
    "Updated {when}": "Mise à jour : {when}",
    "Open on {service}": "Ouvrir sur {service}",
    "The comment was not sent: {why}": "Le commentaire n'a pas été envoyé : {why}",
    "The issue was not created: {why}": "L'issue n'a pas été créée : {why}",
    "From {source}": "Depuis {source}",
    "Dismiss": "Ignorer",
    " or ": " ou ",
    "Assigned to you": "Assignées à vous",
    "Offered to you": "Proposées à vous",
    "Search issues": "Rechercher des issues",
    "No status": "Sans statut",
    "Your settings could not be read.": "Vos paramètres n'ont pas pu être lus.",
    "Your issues could not load": "Vos issues n'ont pas pu se charger",
    "The refresh did not finish.": "L'actualisation ne s'est pas terminée.",
    "{service} was not read.": "{service} n'a pas été lu.",
    "Reading {service}": "Lecture de {service}",
    "{service}, last read: {when}.": "{service}, dernière lecture : {when}.",
    "{service}, read at {time}.": "{service}, lu à {time}.",
    "{service}, last read: {when}. Press to read now":
      "{service}, dernière lecture : {when}. Appuyez pour lire maintenant",
    "Read {service} now": "Lire {service} maintenant",
    "Read {service}": "Lire {service}",
    "No issue matches “{search}”": "Aucune issue ne correspond à « {search} »",
    "Nothing assigned to you": "Rien ne vous est assigné",
    "What {service} assigns to you shows here by itself, every half hour.":
      "Ce que {service} vous assigne s'affiche ici tout seul, toutes les demi-heures.",
    "Read your issues here": "Lisez vos issues ici",
    "To read {others} instead, say where your issues live in this app's Settings, in its menu.":
      "Pour lire plutôt {others}, indiquez où vivent vos issues dans les Paramètres de cette application, dans son menu.",
    "Status": "Statut",
    "Project": "Projet",
    "Labels": "Étiquettes",
    "Updated": "Mise à jour",
    "Issue": "Issue",
    "Posted on {service}": "Publié sur {service}",
    "Kept as a draft: send it from this app's menu":
      "Gardé en brouillon : envoyez-le depuis le menu de cette application",
    "Not in your list any more": "Plus dans votre liste",
    "It may be closed, or assigned to someone else, since the last read.":
      "Elle a peut-être été fermée, ou assignée à quelqu'un d'autre, depuis la dernière lecture.",
    "Draft": "Brouillon",
    "Send": "Envoyer",
    "Discard": "Abandonner",
    "Not created yet: it goes to {service} when you press Send.":
      "Pas encore créée : elle part sur {service} quand vous appuyez sur Envoyer.",
    "The draft was not discarded: {why}": "Le brouillon n'a pas été abandonné : {why}",
    "Create the issue": "Créer l'issue",
    "It could not be dismissed: {why}": "Impossible de l'ignorer : {why}",
    "Nothing offered to you": "Rien ne vous est proposé",
    "Other apps offer next steps here, such as the follow ups of a call. Each waits until you create it or dismiss it.":
      "D'autres applications proposent ici des prochaines étapes, comme les suites d'un appel. Chacune attend que vous la créiez ou l'ignoriez.",
    "New issue": "Nouvelle issue",
    "Title": "Titre",
    "What it is about": "De quoi il s'agit",
    "It is created on {service}.": "Elle est créée sur {service}.",
    "It is created in {place}.": "Elle est créée dans {place}.",
    "Created in {place}": "Créée dans {place}",
    "{place} on {service}": "{place} sur {service}",
    "Created here": "Créée ici",
    "{n} of {total}": "{n} sur {total}",
    "The first {n}": "Les {n} premières",
    "Show the other {n}": "Afficher les {n} autres",
    "Show {n} more": "Afficher {n} de plus",
    "Only the {n} that are here were searched.": "Seules les {n} qui sont ici ont été parcourues.",
    "GitHub gives an app {n} at most.": "GitHub en donne {n} au plus à une application.",
    "See them all on GitHub": "Les voir toutes sur GitHub",
    "It may have been created: look on {service} before you try again.":
      "Elle a peut-être été créée : regardez sur {service} avant de réessayer.",
    "It may have been posted: look on {service} before you try again.":
      "Il a peut-être été publié : regardez sur {service} avant de réessayer.",
    "It may be there already, and {service} could not be read to see: {why}":
      "C'est peut-être déjà fait, et {service} n'a pas pu être lu pour le vérifier : {why}",
    "Look on {service}": "Regarder sur {service}",
    "Send it again": "Envoyer à nouveau",
    "It was there already: nothing was sent twice": "C'était déjà fait : rien n'est parti deux fois",
    "Cancel": "Annuler",
    "Give the issue a title first.": "Donnez d'abord un titre à l'issue.",
  };

  var SAID = {
    "{name} is not connected any more. Connect it again in Settings.":
      "{name} n'est plus connecté. Reconnectez-le dans les Paramètres.",
    "no connection is picked for the {role} role yet: connect one in Connections, or pick one in the {noun}'s menu":
      "aucune connexion n'est encore choisie pour le rôle {role} : ajoutez-en une dans Connexions, ou choisissez-en une dans le menu de l'application",
    "Calls": "Appels",
    "First set your Jira site or cloud id in this app's Settings, in its menu.":
      "Indiquez d'abord votre site Jira ou votre cloud id dans les Paramètres de cette application, dans son menu.",
    "First set the Linear team for new issues in this app's Settings, in its menu.":
      "Indiquez d'abord l'équipe Linear des nouvelles issues dans les Paramètres de cette application, dans son menu.",
    "First set the Jira project key for new issues in this app's Settings, in its menu.":
      "Indiquez d'abord la clé du projet Jira des nouvelles issues dans les Paramètres de cette application, dans son menu.",
    "First set the repository for new issues (owner/name) in this app's Settings, in its menu.":
      "Indiquez d'abord le dépôt des nouvelles issues (propriétaire/nom) dans les Paramètres de cette application, dans son menu.",
    "The service \"{service}\" is not one this app knows. Write github, linear or jira as where your issues live, in this app's Settings, in its menu.":
      "Le service « {service} » n'est pas connu de cette application. Écrivez github, linear ou jira comme endroit où vivent vos issues, dans les Paramètres de cette application, dans son menu.",
    "The service \"{service}\" is not one this app reads. Write github, linear or jira as where your issues live, in this app's Settings, in its menu.":
      "Le service « {service} » n'est pas lu par cette application. Écrivez github, linear ou jira comme endroit où vivent vos issues, dans les Paramètres de cette application, dans son menu.",
    "The Settings say {service}, and the connection is {other}. Pick the one you want in this app's Settings, in its menu.":
      "Les Paramètres disent {service}, et la connexion est {other}. Choisissez celui que vous voulez dans les Paramètres de cette application, dans son menu.",
    "This issue's id does not name a GitHub repository and number.":
      "L'identifiant de cette issue ne nomme pas un dépôt et un numéro GitHub.",
    "Pick an issue to comment on.": "Choisissez une issue à commenter.",
    "Pick a proposal to create.": "Choisissez une proposition à créer.",
    "That proposal is gone. It may have been dismissed.":
      "Cette proposition n'est plus là. Elle a peut-être été ignorée.",
    "This one is already a draft waiting for your Send.":
      "Celle-ci est déjà un brouillon qui attend votre envoi.",
    "The service refused the request.": "Le service a refusé la demande.",
    "The service answered in a shape this app does not read.":
      "Le service a répondu dans un format que cette application ne lit pas.",
    "This one was discarded.": "Celle-ci a été abandonnée.",
    "Open": "Ouverte",
    "Closed": "Fermée",
    "Todo": "À faire",
    "To do": "À faire",
    "To Do": "À faire",
    "In progress": "En cours",
    "In Progress": "En cours",
    "In review": "En revue",
    "In Review": "En revue",
    "Done": "Terminée",
    "Canceled": "Annulée",
    "Cancelled": "Annulée",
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
