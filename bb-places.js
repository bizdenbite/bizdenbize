/* ============================================================
   BizdenBize — Städtesuche mit Places API (New).

   Warum es diese Datei gibt:
   Die alte Klasse google.maps.places.Autocomplete laesst sich in
   neuen Google-Cloud-Projekten nicht mehr freischalten. Die Konsole
   meldet dann LegacyApiNotActivatedMapError, und Google blendet
   "Google Maps kann auf dieser Seite nicht richtig geladen werden"
   ein. Die neue Schnittstelle (AutocompleteSuggestion) liefert nur
   die Vorschlaege; die Liste darunter zeichnen wir selbst.

   Ein Baustein fuer drei Seiten (profile, onboarding, ev-takasi)
   statt drei Kopien, die auseinanderlaufen. Load it after bb-ortak.js.

   Benutzung — bewusst so, dass die Seiten ihre bisherigen Handler
   behalten koennen:

     var ac = BBPlaces.attach(input, { onFehler: function () {...} });
     ac.onPlaceChanged(function () {
       var place = ac.getPlace();   // { name, address_components:[
     });                            //   { long_name, short_name, types } ] }

   Die Form von place entspricht dem Ergebnis der alten Klasse. Hat
   Google nur den Namen geliefert, fehlt address_components — die
   Handler der Seiten haben dafuer schon einen Pfad.

   Ehrlichkeit statt stillem Scheitern:
   - Der Hinweis unter dem Feld (#maps-hinweis) sagt "Öneriler Google
     Maps'ten geliyor." erst, wenn wirklich eine Antwort von Google
     angekommen ist — nicht schon, wenn das Skript geladen wurde.
   - Scheitert eine Anfrage (nicht freigegebene API, Abrechnung,
     Quota, Werbeblocker), steht dort, dass man die Stadt von Hand
     schreiben kann, und onFehler wird gerufen.

   Attribution: Google verlangt bei eigener Oberflaeche den Hinweis
   "Google Maps" im selben Kasten wie die Vorschlaege. Er steht als
   Fusszeile in der Liste.

   A city field in one call (profile.html): the line below the field,
   Google Maps from the first touch on, the suggestions:

     var f = BBPlaces.field(input, {
       chosen: function (city, country) {...},  // from the list; country '' when Google does not name it
       off: function () {...}                   // no suggestions: a typed name has to do
     });
     f.works()                 // true as soon as Google has answered

   One spelling for what is stored:
     BBPlaces.city('Münih')           → 'München'
     BBPlaces.country('Deutschland')  → 'Almanya'
   ============================================================ */
(function () {
  'use strict';

  // Feste Sprache: ohne sie antwortet Places in der Browsersprache,
  // und aus einer Stadt werden "Münih", "Munich" und "München".
  var SPRACHE = 'de';
  var REGION = 'de';
  var MIN_ZEICHEN = 2;
  var WARTE_MS = 250;
  // Nur Orte. Mit 'administrative_area_level_3' kamen Landkreise in die
  // Liste: "Munich" war der Landkreis, hatte keine Orts-Angabe, und die
  // Seiten machten daraus das Bundesland — im Profil stand "Bayern" als
  // Stadt. Ein Landkreis ist keine Stadt.
  var TYPEN = ['locality'];

  // One spelling for everybody, whatever was typed or came from Google: the city in German, the country in Turkish.
  // Otherwise "Münih", "Munich" and "München" would be three places. A name that is not listed stays as it is.
  function spelling(names) {
    var right = Object.create(null);
    Object.keys(names).forEach(function (name) {
      [name].concat(names[name]).forEach(function (other) { right[bbFold(other)] = name; });
    });
    return function (v) {
      var name = String(v == null ? '' : v).trim();
      return right[bbFold(name)] || name;
    };
  }
  var city = spelling({
    'München': ['Münih', 'Munich'], 'Köln': ['Kolonya', 'Cologne'], 'Nürnberg': ['Nuremberg'], 'Münster': [], 'Düsseldorf': [],
    'Frankfurt am Main': ['Frankfurt'], 'Hannover': ['Hanover'], 'Wien': ['Viyana', 'Vienna'], 'Zürich': ['Zürih'],
    'Genf': ['Cenevre', 'Geneva'], 'Brüssel': ['Brüksel', 'Brussels'], 'Den Haag': ['Lahey', 'The Hague']
  });
  var country = spelling({
    'Almanya': ['Deutschland', 'Germany'], 'Avusturya': ['Österreich', 'Austria'], 'İsviçre': ['Schweiz', 'Switzerland', 'Suisse'],
    'Hollanda': ['Niederlande', 'Netherlands', 'Holland'], 'Belçika': ['Belgien', 'Belgium', 'Belgique'], 'Fransa': ['Frankreich', 'France'],
    'Türkiye': ['Türkei', 'Turkey'], 'Birleşik Krallık': ['Vereinigtes Königreich', 'United Kingdom', 'England', 'İngiltere'],
    'İtalya': ['Italien', 'Italy', 'Italia'], 'İspanya': ['Spanien', 'Spain', 'España'], 'İsveç': ['Schweden', 'Sweden'],
    'Danimarka': ['Dänemark', 'Denmark'], 'Norveç': ['Norwegen', 'Norway'], 'Polonya': ['Polen', 'Poland'],
    'Çekya': ['Tschechien', 'Czechia', 'Czech Republic'], 'Lüksemburg': ['Luxemburg', 'Luxembourg'], 'Yunanistan': ['Griechenland', 'Greece'],
    'Portekiz': ['Portugal'], 'Macaristan': ['Ungarn', 'Hungary'], 'Romanya': ['Rumänien', 'Romania'], 'Bulgaristan': ['Bulgarien', 'Bulgaria'],
    'Kanada': ['Canada'], 'ABD': ['Vereinigte Staaten von Amerika', 'Vereinigte Staaten', 'United States', 'USA']
  });

  var TXT_AUSGEFALLEN = 'Şehir önerileri şu an çalışmıyor — şehrinizi elle yazabilirsiniz.';
  var TXT_LAEUFT = 'Öneriler Google Maps\'ten geliyor.';
  var TXT_LEER = 'Sonuç bulunamadı.';

  function hinweis(text) {
    var h = document.getElementById('maps-hinweis');
    if (h) h.textContent = text;
  }

  var zaehler = 0;

  function attach(input, opts) {
    opts = opts || {};
    if (!input || input._bbPlaces) return input && input._bbPlaces;

    var api = {
      _place: null,
      _cb: null,
      getPlace: function () { return this._place; },
      onPlaceChanged: function (f) { this._cb = f; },
      works: function () { return antwortGesehen && !ausgefallen; }
    };
    input._bbPlaces = api;

    var lib = null;
    var token = null;
    var vorschlaege = [];
    var aktiv = -1;
    var anfrageNr = 0;
    var timer = null;
    var ausgefallen = false;
    var antwortGesehen = false;
    var offen = false;

    // ── Liste ──────────────────────────────────────────────
    var boxId = 'bb-places-liste-' + (++zaehler);
    var box = document.createElement('div');
    box.id = boxId;
    box.setAttribute('role', 'listbox');
    box.style.cssText =
      'position:fixed;display:none;z-index:2147483000;box-sizing:border-box;' +
      'background:#fff;color:#1c1a17;border:1px solid rgba(0,0,0,.18);' +
      'border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.18);' +
      'overflow:hidden;font-size:14px;line-height:1.3;';
    document.body.appendChild(box);

    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-controls', boxId);

    function positionieren() {
      var r = input.getBoundingClientRect();
      box.style.left = r.left + 'px';
      box.style.top = (r.bottom + 2) + 'px';
      box.style.width = r.width + 'px';
    }

    function schliessen() {
      offen = false;
      aktiv = -1;
      box.style.display = 'none';
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
    }

    function markieren(i) {
      var zeilen = box.querySelectorAll('[role="option"]');
      for (var k = 0; k < zeilen.length; k++) {
        var an = (k === i);
        zeilen[k].style.background = an ? '#F3ECE0' : '#fff';
        zeilen[k].setAttribute('aria-selected', an ? 'true' : 'false');
        if (an) input.setAttribute('aria-activedescendant', zeilen[k].id);
      }
      aktiv = i;
    }

    function textVon(x) {
      if (!x) return '';
      return typeof x.text === 'string' ? x.text : String(x);
    }

    function zeigen(liste) {
      vorschlaege = liste.filter(function (s) { return s && s.placePrediction; });
      box.textContent = '';
      var meldung = null;
      if (!vorschlaege.length) {
        meldung = document.createElement('div');
        meldung.style.cssText = 'padding:12px 14px;color:#6B5E4E;';
        meldung.textContent = TXT_LEER;
        box.appendChild(meldung);
      }
      vorschlaege.forEach(function (s, i) {
        var pp = s.placePrediction;
        var z = document.createElement('div');
        z.id = boxId + '-' + i;
        z.setAttribute('role', 'option');
        z.setAttribute('aria-selected', 'false');
        // 44px: Antippen auf dem Handy.
        z.style.cssText = 'padding:10px 14px;min-height:44px;box-sizing:border-box;cursor:pointer;display:flex;flex-direction:column;justify-content:center;';
        var haupt = document.createElement('span');
        haupt.style.fontWeight = '600';
        haupt.textContent = textVon(pp.mainText) || textVon(pp.text);
        z.appendChild(haupt);
        var zweit = textVon(pp.secondaryText);
        if (zweit) {
          var s2 = document.createElement('span');
          s2.style.cssText = 'font-size:12px;color:#6B5E4E;';
          s2.textContent = zweit;
          z.appendChild(s2);
        }
        z.addEventListener('mouseenter', function () { markieren(i); });
        z.addEventListener('click', function () { waehlen(i); });
        box.appendChild(z);
      });
      var fuss = document.createElement('div');
      fuss.style.cssText = 'padding:6px 14px;font-size:11px;color:#6B5E4E;border-top:1px solid rgba(0,0,0,.08);text-align:right;';
      fuss.textContent = 'Google Maps';
      box.appendChild(fuss);
      positionieren();
      box.style.display = 'block';
      offen = true;
      aktiv = -1;
      input.setAttribute('aria-expanded', 'true');
    }

    // Fokus im Feld halten, wenn jemand die Liste antippt.
    box.addEventListener('mousedown', function (e) { e.preventDefault(); });

    // Die Seiten nehmen die Stadt aus 'locality' oder 'postal_town' und
    // fallen sonst auf das Bundesland (administrative_area_level_1)
    // zurueck. Fehlt der Ort, ist das Bundesland keine Stadt: dann
    // entfaellt es, und die Seiten nehmen den gewaehlten Namen.
    function hatOrtKomp(komp) {
      return komp.some(function (c) {
        return c.types.indexOf('locality') !== -1 || c.types.indexOf('postal_town') !== -1;
      });
    }
    function nurOrtAlsStadt(komp) {
      if (hatOrtKomp(komp)) return komp;
      return komp.filter(function (c) {
        return c.types.indexOf('administrative_area_level_1') === -1;
      });
    }

    // ── Bibliothek ─────────────────────────────────────────
    function bibliothek() {
      if (lib) return Promise.resolve(lib);
      var g = window.google && window.google.maps;
      if (!g) return Promise.reject(new Error('Maps nicht geladen'));
      var p = g.importLibrary ? g.importLibrary('places') : Promise.resolve(g.places);
      return p.then(function (L) {
        if (!L || !L.AutocompleteSuggestion) {
          throw new Error('Places (New) nicht verfuegbar');
        }
        lib = L;
        return L;
      });
    }

    function fehler(e) {
      if (window.console) console.warn('[BizdenBize] Ortssuche ausgefallen:', e);
      ausgefallen = true;
      schliessen();
      hinweis(TXT_AUSGEFALLEN);
      if (typeof opts.onFehler === 'function') {
        try { opts.onFehler(e); } catch (e2) { if (window.console) console.warn(e2); }
      }
    }

    // ── Suche ──────────────────────────────────────────────
    function suchen(text) {
      var nr = ++anfrageNr;
      bibliothek().then(function (L) {
        if (!token) token = new L.AutocompleteSessionToken();
        return L.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: text,
          includedPrimaryTypes: TYPEN,
          language: SPRACHE,
          region: REGION,
          sessionToken: token
        });
      }).then(function (antwort) {
        if (nr !== anfrageNr) return;   // Eingabe hat sich inzwischen geaendert
        if (!antwortGesehen) {
          antwortGesehen = true;
          hinweis(TXT_LAEUFT);
        }
        zeigen((antwort && antwort.suggestions) || []);
      }).catch(function (e) {
        if (nr !== anfrageNr) return;
        fehler(e);
      });
    }

    function waehlen(i) {
      var s = vorschlaege[i];
      if (!s || !s.placePrediction) return;
      var pp = s.placePrediction;
      var name = textVon(pp.mainText) || textVon(pp.text);
      schliessen();
      anfrageNr++;   // laufende Anfragen verwerfen
      input.value = city(name);

      function fertig(place) {
        api._place = place;
        token = null;   // Sitzung beendet; die naechste bekommt ein neues Token
        if (api._cb) api._cb();
      }

      var details;
      try {
        var p = pp.toPlace();
        details = p.fetchFields({ fields: ['addressComponents', 'displayName'] }).then(function () {
          var komp = (p.addressComponents || []).map(function (c) {
            return { long_name: c.longText, short_name: c.shortText, types: c.types || [] };
          });
          var hatOrt = hatOrtKomp(komp);
          var nm = p.displayName || name;
          return {
            name: hatOrt ? nm : city(nm), // Google calls some cities by their English name and leaves out the place
            address_components: nurOrtAlsStadt(komp)
          };
        });
      } catch (e) {
        details = Promise.reject(e);
      }
      details.then(fertig, function (e) {
        // Details nicht erhalten: der Name allein reicht den Seiten.
        if (window.console) console.warn('[BizdenBize] Ortsdetails fehlen:', e);
        fertig({ name: name });
      });
    }

    // ── Eingabe ────────────────────────────────────────────
    input.addEventListener('input', function () {
      if (timer) clearTimeout(timer);
      var text = input.value.trim();
      if (ausgefallen) return;
      if (text.length < MIN_ZEICHEN) {
        anfrageNr++;
        schliessen();
        return;
      }
      timer = setTimeout(function () { suchen(text); }, WARTE_MS);
    });

    input.addEventListener('keydown', function (e) {
      if (!offen) return;
      var n = vorschlaege.length;
      if (e.key === 'ArrowDown' && n) {
        e.preventDefault();
        markieren(aktiv + 1 >= n ? 0 : aktiv + 1);
      } else if (e.key === 'ArrowUp' && n) {
        e.preventDefault();
        markieren(aktiv - 1 < 0 ? n - 1 : aktiv - 1);
      } else if (e.key === 'Enter' && aktiv >= 0) {
        e.preventDefault();
        waehlen(aktiv);
      } else if (e.key === 'Escape') {
        schliessen();
      }
    });

    input.addEventListener('blur', function () {
      setTimeout(schliessen, 200);
    });

    window.addEventListener('resize', function () { if (offen) positionieren(); });
    window.addEventListener('scroll', function () { if (offen) positionieren(); }, true);

    return api;
  }

  // ── A city field with everything around it ──
  // Google Maps is loaded when the member touches the field, not earlier: the line below the field and legal.html say so.
  function field(input, opts) {
    var ac = null, loaded = false, before = input.value;
    var line = document.createElement('div');
    line.id = 'maps-hinweis';
    line.style.cssText = 'font-size:11px;color:var(--muted,#6B5E4E);margin-top:4px;line-height:1.4;';
    line.textContent = 'Şehir alanına dokunduğunuzda şehir önerileri Google Maps\'ten yüklenir.';
    input.insertAdjacentElement('afterend', line);

    function load() {
      if (loaded) return;
      loaded = true;
      before = input.value;
      hinweis('Şehir önerileri yükleniyor...');
      var s = document.createElement('script');
      s.src = 'https://maps.googleapis.com/maps/api/js?key=AIzaSyDWaa92cmVyEfJHMkImWe01RBq17HM9PNA&libraries=places&language=de&region=DE&callback=bbPlacesReady';
      s.async = true;
      s.onerror = function () { hinweis(TXT_AUSGEFALLEN); opts.off(); };
      s.onload = function () { hinweis('Yazmaya başladığınızda öneriler Google Maps\'ten gelir.'); };
      document.head.appendChild(s);
    }
    window.bbPlacesReady = function () { // Google calls this when it is ready
      ac = attach(input, { onFehler: opts.off });
      ac.onPlaceChanged(function () {
        var place = ac.getPlace(), parts = place.address_components || [];
        var part = function (type) {
          var found = parts.filter(function (c) { return c.types.indexOf(type) !== -1; })[0];
          return found && found.long_name;
        };
        opts.chosen(city(part('locality') || part('postal_town') || place.name), country(part('country')));
      });
      if (input.value !== before) input.dispatchEvent(new Event('input')); // typed while Google was loading
    };
    input.addEventListener('focus', load);
    input.addEventListener('pointerdown', load); // on a phone the focus can come later
    return { works: function () { return !!ac && ac.works(); } };
  }

  window.BBPlaces = { attach: attach, field: field, city: city, country: country };
})();
