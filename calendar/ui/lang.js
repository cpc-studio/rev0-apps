/* The app's words in the board's language (rev0.lang). The English text is the key:
   T("Sent {when}", { when: "today" }). Add the French of a new text to FR, or it stays
   English. SAID holds what a job or the board answers, read with T.said. */
var T = (function () {
  var FR = {
    "Same as yours": "Comme le vôtre",
    "No time zone is called {name}": "Aucun fuseau horaire ne s'appelle {name}",
    "{zone} is shown already": "{zone} est déjà affiché",
    "Four zones at most: remove one first": "Quatre fuseaux au plus : retirez-en un d'abord",
    "You": "Vous",
    "Remove {zone}": "Retirer {zone}",
    "{from} to {to}": "{from} à {to}",
    "No hour suits every zone on this day": "Aucune heure ne convient à tous les fuseaux ce jour-là",
    "Time zones": "Fuseaux horaires",
    "Add a city or zone": "Ville ou fuseau",
    "Add a time zone": "Ajouter un fuseau horaire",
    "All of you work {span}": "Vous travaillez tous {span}",
    "All of you are awake {span}": "Vous êtes tous réveillés {span}",
    "Today": "Aujourd'hui",
    "Close": "Fermer",
    "Reading...": "Lecture...",
    "Last read: {when}": "Dernière lecture : {when}",
    "Read now": "Lire maintenant",
    "In the CRM": "Dans le CRM",
    "Send": "Envoyer",
    "Cancel": "Annuler",
    "Lead": "Prospect",
    "Qualified": "Qualifié",
    "Proposal": "Proposition",
    "Won": "Gagné",
    "Last read: {when}.": "Dernière lecture : {when}.",
    "Read at {time}.": "Lu à {time}.",
    "The board says: {why}": "Le tableau indique : {why}",
    "It could not be opened: {why}": "L'ouverture a échoué : {why}",
    "Your guests get it when you press Send.":
      "Vos invités la reçoivent quand vous appuyez sur Envoyer.",
    "The event could not be read: {why}": "L'événement n'a pas pu être lu : {why}",
    "Accepted": "Accepté",
    "Declined": "Refusé",
    "Maybe": "Peut-être",
    "No answer yet": "Pas encore de réponse",
    "Open a Calls room": "Ouvrir un salon d'appel",
    "When": "Quand",
    "Where": "Où",
    "Organizer": "Organisateur",
    "Account": "Compte",
    "Accounts": "Comptes",
    "Guests": "Invités",
    "Notes": "Notes",
    "Open in your calendar": "Ouvrir dans votre calendrier",
    "Calls is not installed on this board, so a room cannot be opened.":
      "Appels n'est pas installé sur ce tableau, aucun salon ne peut donc être ouvert.",
    "Opening the Calls room failed: {why}": "L'ouverture du salon d'appel a échoué : {why}",
    "New event": "Nouvel événement",
    "Title": "Titre",
    "Day": "Jour",
    "Start": "Début",
    "End": "Fin",
    "Guests, one email per line": "Invités, un e-mail par ligne",
    "Give the invite a title.": "Donnez un titre à l'invitation.",
    "Pick a day.": "Choisissez un jour.",
    "Pick a start and an end time.": "Choisissez une heure de début et une heure de fin.",
    "The end must come after the start.": "La fin doit venir après le début.",
    "It ends the next day: {day}, {time}.": "Il se termine le lendemain : {day}, {time}.",
    "Your settings could not be read, so the week starts on Sunday: {why}":
      "Vos paramètres n'ont pas pu être lus, la semaine commence donc le dimanche : {why}",
    "Your settings could not be read, so the week starts on Monday: {why}":
      "Vos paramètres n'ont pas pu être lus, la semaine commence donc le lundi : {why}",
    "(no title)": "(sans titre)",
    "{day}, all day": "{day}, toute la journée",
    "{from} to {to}, all day": "{from} au {to}, toute la journée",
    "{day}, {from} to {to}": "{day}, de {from} à {to}",
    "Something went wrong.": "Une erreur s'est produite.",
    "Not allowed: {why}": "Non autorisé : {why}",
    "It took too long: {why}": "Cela a pris trop de temps : {why}",
    "All day": "Journée",
    "Open this day": "Ouvrir ce jour",
    "{n} clash": "{n} conflit",
    "{n} clashes": "{n} conflits",
    "Calendar": "Calendrier",
    "Week": "Semaine",
    "Your calendar is not connected to this app.": "Aucun calendrier n'est connecté à cette application.",
    "Month": "Mois",
    "Event": "Événement",
    "Reading your calendar": "Lecture de votre calendrier",
    "Last read: {when}. Press to read now": "Dernière lecture : {when}. Appuyez pour lire maintenant",
    "Read your calendar now": "Lire votre calendrier maintenant",
    "Read your calendar here.": "Lisez votre calendrier ici.",
    "Your events show on these hours, and the guests your CRM knows are marked.":
      "Vos événements s'affichent sur ces heures, et les invités que votre CRM connaît sont signalés.",
    "Your calendar could not load: {why}": "Votre calendrier n'a pas pu se charger : {why}",
    "Your calendar could not be read: {why}": "Votre calendrier n'a pas pu être lu : {why}",
    "That event is not in this app: it may be outside the days it reads":
      "Cet événement n'est pas dans cette application : il est peut-être en dehors des jours qu'elle lit",
    "Before": "Avant",
    "After": "Après",
    "These do not look like emails: {list}": "Ceci ne ressemble pas à des e-mails : {list}",
    "Kept as a draft: send it from this app's menu":
      "Gardée en brouillon : envoyez-la depuis le menu de cette application",
    "Your calendar is not connected to this app. The board says: {why}":
      "Aucun calendrier n'est connecté à cette application. Le tableau indique : {why}",
    "The invite was not sent: {why}": "L'invitation n'a pas été envoyée : {why}",
    "Clashes with {events}": "En conflit avec {events}",
    "With {name}": "Avec {name}",
    "The room is ready": "Le salon est prêt",
    "The CRM could not be read: {why}": "Le CRM n'a pas pu être lu : {why}",
    "{first} to {last}": "{first} à {last}",
    "Now, until {time}": "En cours, jusqu'à {time}",
    "Next up": "À suivre",
    "Shown as": "Légende",
    "With a CRM contact": "Avec un contact du CRM",
    "Everything else": "Tout le reste",
    "{start} to {end}": "de {start} à {end}",
    "Nothing planned on this day": "Rien de prévu ce jour",
    "Nothing planned this week": "Rien de prévu cette semaine",
    "Your calendar has not been read yet": "Votre calendrier n'a pas encore été lu",
    "Reading this day...": "Lecture de ce jour...",
    "Reading these days...": "Lecture de ces jours...",
    "This day is not read yet": "Ce jour n'est pas encore lu",
    "These days are not read yet": "Ces jours ne sont pas encore lus",
    "{n} day here is not read yet": "{n} jour ici n'est pas encore lu",
    "{n} days here are not read yet": "{n} jours ici ne sont pas encore lus",
    "Read it": "Le lire",
    "Read them": "Les lire",
    "These days could not be read: {why}": "Ces jours n'ont pas pu être lus : {why}",
    "Week of {day}": "Semaine du {day}",
    "{account} needs a new sign in.": "{account} demande une nouvelle connexion.",
    "Sign in again": "Se reconnecter",
    "Open this app's menu, then Settings": "Ouvrez le menu de cette application, puis Paramètres",
    "{account} could not be read: {why}": "{account} n'a pas pu être lu : {why}",
    "You declined it": "Vous l'avez refusé",
    "Marked as free time": "Marqué comme temps libre",
    "Try again": "Réessayer",
    "Open your calendar": "Ouvrir votre calendrier",
    "Invite sent": "Invitation envoyée",
    "It is in your calendar": "C'est dans votre calendrier",
    "It was there already: nothing was sent twice": "C'était déjà fait : rien n'est parti deux fois",
    "Send it again": "Envoyer à nouveau",
    "The invite was not sent. Your words are still here.":
      "L'invitation n'a pas été envoyée. Votre texte est toujours là.",
    "It is in your calendar already, without what you changed since. Change it there, or send this one too.": "Il est déjà dans votre agenda, sans ce que vous avez changé depuis. Modifiez-le là-bas, ou envoyez aussi celui-ci.",
    "It may have been created: look in your calendar before you try again.":
      "L'événement a peut-être été créé : regardez dans votre calendrier avant de réessayer.",
    "It may be there already, and your calendar could not be read to see: {why}":
      "C'est peut-être déjà fait, et votre calendrier n'a pas pu être lu pour le vérifier : {why}",
  };

  var SAID = {
    // Why an account cannot be used, as the board says it.
    "This app uses no {name} account yet. Pick one in the app's settings.":
      "Cette application n'utilise pas encore de compte {name}. Choisissez-en un dans les paramètres de l'application.",
    "{name} is not connected yet. Sign in from Settings, Connections.":
      "{name} n'est pas encore connecté. Connectez-vous depuis Paramètres, Connexions.",
    "The connection to {name} has expired. Sign in again from Settings, Connections.":
      "La connexion à {name} a expiré. Reconnectez-vous depuis Paramètres, Connexions.",
    "Signing in to {name} is not set up any more. Set it up again in the app's settings, then sign in.":
      "La connexion à {name} n'est plus configurée. Configurez-la à nouveau dans les paramètres de l'application, puis connectez-vous.",
    "Signing in to {name} is not set up any more. Set it up again in Settings, Apps, then sign in.":
      "La connexion à {name} n'est plus configurée. Configurez-la à nouveau dans Paramètres, Applications, puis connectez-vous.",
    "This {name} account is not connected here. Connect it in the app's settings.":
      "Ce compte {name} n'est pas connecté ici. Connectez-le dans les paramètres de l'application.",
    "{account} is not connected here. Connect it in the app's settings.":
      "{account} n'est pas connecté ici. Connectez-le dans les paramètres de l'application.",
    "This {name} account has not allowed what this app needs. Allow it in Settings, Connections.":
      "Ce compte {name} n'a pas autorisé ce dont l'application a besoin. Autorisez-le dans Paramètres, Connexions.",
    "{account} has not allowed what this app needs. Allow it in Settings, Connections.":
      "{account} n'a pas autorisé ce dont l'application a besoin. Autorisez-le dans Paramètres, Connexions.",
    "{name} is not connected any more. Connect it again in Settings.":
      "{name} n'est plus connecté. Reconnectez-le dans les Paramètres.",
    "no connection is picked for the {role} role yet: connect one in Connections, or pick one in the {noun}'s menu":
      "aucune connexion n'est encore choisie pour le rôle {role} : ajoutez-en une dans Connexions, ou choisissez-en une dans le menu de l'application",
    "calendar": "calendrier",
    "The calendar answered in a shape this app does not read (no events or items).":
      "Le calendrier a répondu dans un format que cette application ne lit pas (ni events ni items).",
    "Reading the calendar failed: {why}": "La lecture du calendrier a échoué : {why}",
    "Google Calendar could not be reached.": "Google Agenda est injoignable.",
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
