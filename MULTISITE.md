# FLORESQ – Mehrstandortbetrieb (Entwicklungsstand)

## Betriebstrennung
- Der bestehende RIBE-Pilot in `index.html` bleibt ohne `?site=` im bisherigen Modus (unveränderte Datenquellen/Schlüssel).
- `standorte.html` ist die neue Standortübersicht. Ohne Freigabe zeigt sie ausschließlich ausdrücklich fiktive Beispiele.
- Das bestehende Erfassungs- und Auswertungsinterface wird mit `index.html?site=<site_key>` wiederverwendet, **nicht** kopiert oder neu gestaltet.
- Im neuen Modus werden Betriebsdaten ausschließlich in `floresq_site_records` verwendet. User und Site werden vor dem Anzeigen geprüft; lokale Gerätesicherung und Warteschlange haben eine eigene Namespace pro Konto und Betrieb.
- RLS in `supabase/001_floresq_multisite.sql` ist verpflichtend. Ein Filter im Frontend ist kein Schutz. Nutzer können ihre Mitgliedschaften nicht selbst ändern.
- Betreiber: Standort lesen und erfassen. Viewer: nur Auswertung. Management: lesen/erfassen an ausdrücklich zugewiesenen Standorten. Mehrere Standortmitgliedschaften erlauben eine Regionalansicht. Ein Manager sieht nicht automatisch fremde Standorte.
- Die neue Standortübersicht summiert reale erfasste Gewichte und gemeldete Essenszahlen; fehlende Werte werden nicht als 0 dargestellt. Sie enthält bewusst noch keinen methodisch fragwürdigen Kosten- oder g/Portion-Vergleich (dafür müssen gültige Bezugsgrößen geklärt sein).

## Datenbank-QA – 25.12.2026
- Separates, leeres kostenloses Supabase-Projekt (EU-Region) erstellt. Die RIBE-Produktivdatenbank wurde nicht verändert.
- Migration 001 erfolgreich installiert. Zusätzlicher automatisierter PostgreSQL-Test `supabase/verify_multisite_qa.sql` mit vier synthetischen Konten, zwei Standorten und transaktionalem Rollback erfolgreich.
- Geprüft: berechtigte Lese-/Schreib-/Löschvorgänge; fremde Lese-/Schreib-/Löschvorgänge abgewiesen; keine Selbstvergabe von Mitgliedschaften; Viewer nur lesend; Manager nur zugewiesene Standorte; unveränderliche Standortidentität auch für Manager; nicht zugewiesener Benutzer; Deaktivierung und Entzug; anonymer Zugriff ausgeschlossen.
- Tabellenrechte für anonymen Zugriff, Mitgliedschaftsänderung und TRUNCATE geprüft; RLS auf allen drei neuen Tabellen aktiviert. Anschließend keine Testnutzer/Standorte/Datensätze vorhanden. Supabase Security/Performance/Health-Prüfung abgeschlossen, keine Warnungen gemeldet.
- Bestandsprojekt separat nur lesend geprüft: 704 Legacy-Datensätze, alle einem vorhandenen Benutzer zugeordnet; Legacy-RLS beschränkt SELECT/INSERT/UPDATE/DELETE auf authentifizierten Eigentümer. Unnötiges TRUNCATE-Grant auf Legacy-Tabelle vor Einführung separater Benutzer prüfen und entziehen; Hinweise des Security-Linters zur Passwortprüfung und zur Ausführbarkeit einer bestehenden SECURITY-DEFINER-Funktion separat bewerten.
- Browser-Smoke-Test in GitHub Actions mit Mock-Datenschnittstelle erfolgreich (Run 51751072510, Commit 7a0eacf): Tablet-/Mobile-Layout, Demo, abgeschaltete Cloud, Ein-Betrieb-Zugang, fremder Direktlink blockiert, berechtigtes operatives UI, Zwei-Betrieb-Management. Live-Auth-/REST- und Mehrgeräte-Tests bleiben als weitere Freigabeschritte.

## Freigabe – zwingend vor produktivem Einsatz
1. Aktuellen Stand und die Rechte im Supabase-Projekt prüfen. Eine **Staging-Instanz mit separat angelegten Testkonten** verwenden. Das bestehende öffentliche Auth/API-Projekt und die RLS-Regeln der Legacy-Tabelle `iq_sync_records` müssen separat geprüft werden; keine neuen Benutzer im Legacy-Projekt zulassen, bevor ausgeschlossen ist, dass diese über alte Endpunkte fremde Daten abrufen können.
2. SQL-Migration 001 im Staging ausführen. Sie ist additiv und verändert keine vorhandenen Pilotdatensätze. Es werden keine Standorte oder Nutzer automatisch freigeschaltet.
3. `verify_multisite_staging.sql` mit drei vorhandenen verschiedenen Staging-Testkonten ausführen (Operator A, Viewer B, Manager A+B). Der Test rollt seine Fixtures zurück.
4. Über Supabase-Admin kontrolliert Standort und Mitgliedschaften anlegen. Nur der Administrator darf dies durchführen. Beispiel (echte IDs nur in Admin-Konsole, nicht im Repository):
   ```sql
   insert into public.floresq_sites(site_key,name)
   values ('betrieb-a','Betrieb A'),('betrieb-b','Betrieb B');
   -- user_id durch die echten UUIDs der dafür freigegebenen Auth-Konten ersetzen
   insert into public.floresq_site_memberships(site_key,user_id,role)
   values ('betrieb-a','<UUID_A>','operator'),
          ('betrieb-b','<UUID_B>','operator'),
          ('betrieb-a','<UUID_MANAGEMENT>','manager'),
          ('betrieb-b','<UUID_MANAGEMENT>','manager');
   ```
5. In `multisite-config.js` **erst im Staging** `enabled: true`, korrekte HTTPS-URL und öffentlichen Publishable/Anon-Key konfigurieren. Niemals Service-Role-Key eintragen.
6. Mit realen getrennten Testkonten prüfen: eigener Standort; fremde URL; direkte API-Abfragen; Schreiben/Löschen fremder Daten; Manager mit zwei Betrieben; Rechteentzug; Login/Logout und geteilter Tablet-Einsatz; Warteschlange und Konflikte bei mehreren Geräten; Datenbank- und Wiederherstellungstests. Auf iPad und Desktop testen.
7. RIBE-Übernahme separat planen und Kontrollen (Einträge, Gewichte, Tages-/Essenszahlen) durchführen. **Keine automatische Migration**: Die Legacy-Tabelle trennt aktuell nach Benutzer-ID, die neue nach Site; eine ungeprüfte Übernahme könnte Duplikate oder widersprüchliche Tageszahlen erzeugen. Erst danach WISAG-Freigabe/IT-Einführung und Produktionsumstellung planen.

## Grenzen dieser Version
- Cloud-Freigabe standardmäßig aus: keine Produktionseinführung, keine Datenbankänderung, keine Echtdatenübernahme. Standortverwaltung/Mitgliedschaften noch über Backend-Admin; ein Admin-UI gehört zu einer späteren Ausbaustufe.
- Browser-Storage ist keine eigenständige Sicherheitsgrenze. Tablets sollten fest einem Betrieb zugeordnet bleiben und beim Nutzerwechsel abgemeldet werden. In Site-Modus wird die Oberfläche erst nach Online-Autorisierung freigegeben.
- Gemeinsame Änderungen sind derzeit Last-write-wins; Konflikt-, Recovery- und Mehrgeräte-Tests sind vor Freigabe erforderlich. Der neue Modus lädt Cloud-Datensätze autoritativ und überträgt nur explizite Queue-Operationen, damit lokale ältere Backups gelöschte Datensätze nicht automatisch wiederherstellen.
- Der Service Worker speichert nur statische App-Ressourcen, keine Cloud/API-Antworten. Die lokale Speicherung im bestehenden Pilot bleibt erhalten.
- Unit-Test mit Mock-Netzwerk: `node tests/unit.cjs`. Vollständiger Browser-Test mit Chromium: `python3 -m http.server 8765` (in einem Terminal) und `python3 tests/smoke.py` (zweites Terminal). Die Staging-RLS-Tests sind separat auszuführen; ein Mock ersetzt diese nicht.


## Administratorbereich (QA)
- `admin.html`: Betriebe anlegen, deaktivieren/reaktivieren, neue E-Mail-Zugänge mit kryptografisch zufälligem Passwort erstellen, vorhandene bestätigte Konten über Konto-ID und E-Mail zuweisen, Standortrechte entziehen. Keine Löschung von Betrieben oder Fachdatensätzen.
- Migration `supabase/002_floresq_administration.sql` und Edge Function `supabase/functions/floresq-admin/index.ts` ausschließlich in QA installieren. Funktion mit JWT-Prüfung deployen; sie verifiziert zusätzlich den Nutzer durch Auth und prüft serverseitig bei jeder Anfrage die geschützte Administratorliste. Adminstatus verleiht keinen impliziten Zugriff auf Fachdatensätze.
- Berechtigung erst nach Identitätsprüfung durch einen vertrauenswürdigen Projektadministrator: bestehendes bestätigtes Auth-Konto über dessen UUID in `public.floresq_admins` eintragen. Kein Self-Signup für Admin. Keine reale Admin-UUID im Repo hinterlegen. Erst danach kann sich der Administrator in der aktivierten QA-Instanz anmelden.
- Erstellung setzt eine ausdrücklich geprüfte betriebliche E-Mail voraus. Es wird keine E-Mail verschickt; das starke Passwort wird nach Erstellung einmal angezeigt und muss über einen sicheren Kanal übergeben werden. In der Standortübersicht kann der Benutzer sein Passwort selbst ändern. Keine erzwungene Passwortänderung, kein automatisierter Einladungs-/Reset-Mail-Workflow. Wiederherstellung nur über geprüfte Supportprozesse. Bei fehlgeschlagener Standortzuordnung kann der neu erzeugte Zugang anhand der ID und E-Mail neu zugewiesen werden. Kein Passwort in Code oder Datenbank-Adminlisten speichern. 
- Cloud-Konfiguration im Branch bleibt deaktiviert. Reales QA-Konto für Sascha erst nach Angabe/Bestätigung einer gewünschten betrieblichen E-Mail anlegen. Produktionsmigration und Freigabe bleiben separat.


### QA-Prüfung Administration (25.12.2026)
Echte Supabase Auth-/REST-/Edge-Aufrufe erfolgreich: Adminstatus, anonymer Zugriff abgewiesen, zwei Testbetriebe, Duplikat abgewiesen, erzeugter Benutzer meldet sich an, Mitarbeiter kann weder Admin-API nutzen noch sich Admin-Rechte geben, nur eigener Standort sichtbar, eigener Schreibzugriff erfolgreich/Fremdstandort abgewiesen, zweite Session liest denselben Datensatz, explizite zweite Viewer-Zuordnung (Schreibzugriff abgewiesen), Deaktivierung und Entzug sofort wirksam. Lokale Unit-Tests (vorhanden) erfolgreich. Der neue browserbasierte Mock-Test wird im CI ausgeführt; lokale Chromium-Installation fehlt. Keine Produktivdaten berührt. Bereinigung synthetischer QA-Konten/-Datensätze erfordert noch die bestätigte Löschoperation; beide Testzugänge bleiben isoliert, Mitarbeiterrechte entzogen. Security-Check meldet deaktivierten Schutz vor bekannten kompromittierten Passwörtern; vor produktiver Freigabe prüfen/aktivieren. Keine reale Admin-Freischaltung oder Produktionsmigration.
