# Modulo clinico condiviso

Il contratto HTTP è in [clinical-api.openapi.json](clinical-api.openapi.json). Il modulo è aggiuntivo: `Tenant.featureFlags.clinical.enabled`, `medicalEnabled` e `trainingEnabled` sono falsi in assenza di configurazione. L'abilitazione è esplicita da parte del titolare del centro; i flag non modificano selezioni, bozze o flussi delle valutazioni ordinarie senza percorso.

## Regole applicate

- Ogni richiesta staff verifica utente attivo, appartenenza attuale a tenant e sede selezionata, ruolo e membership esplicita al percorso. Essere titolare non dà accesso automatico a tutti i percorsi. La revoca della membership vale anche per i contributi propri; il livello operativo non legge contenuti clinici propri precedenti.
- I contributi di altri professionisti sono leggibili se confermati o appartenenti a una valutazione completata, nei limiti della visibilità. Il PT usa il livello operativo. `clinicalVisibility` conserva il livello della valutazione: dopo un downgrade, una valutazione clinica precedente non diventa operativa.
- I risultati giornalieri richiedono una valutazione propria, `DRAFT`, creata oggi. Conferma e passaggio di giornata mantengono il blocco esistente. La rivalutazione crea una nuova valutazione con riferimenti e configurazione, senza copiare risultati, attività eseguite o allegati. Il clone ordinario rimane distinto.
- Problemi e obiettivi sono longitudinali; gli altri contributi iniziano in bozza. Programmi, referti e prescrizioni confermati richiedono una nuova revisione. Una seduta conserva lo snapshot della versione programmata; alla conferma le attività senza risultato restano `NOT_RECORDED`.
- `expectedVersion` evita sovrascritture concorrenti. Le creazioni e i comandi con `operationId` UUID conservano una ricevuta nella stessa transazione: lo stesso comando non duplica dati, un payload differente con la stessa chiave produce conflitto.
- Una rilevazione non raccolta non crea una misura. Uno zero esplicito è distinto dall'assenza. I valori quantitativi sono `Observation` canoniche, collegate al finding. Correzioni di bozze conservano la misura precedente, marcandola non valida con motivo di sostituzione. Un'osservazione importata collegata non viene duplicata o sovrascritta.
- Il lato non specificato usa `UNSPECIFIED` solo per le nuove misure cliniche; il lato originale resta nei metadata. I default e i dati storici delle misure ordinarie restano invariati. Il confronto separa parametro, unità, lato, metodo, protocollo/versione e provenienza.
- Documenti e media restano privati, con verifica del contenuto e download autenticato. La revisione documentale conserva i metadata del file originale. La pubblicazione al paziente è un'azione esplicita sulla versione confermata di programma, documento o referto. Il feedback a domicilio è dichiarato dal paziente e non diventa un risultato professionale.
- Con il flag disabilitato le scritture cliniche cessano e lo storico autorizzato resta consultabile. Revocare una membership rimane possibile anche con percorso concluso o modulo disabilitato, per rimuovere l'accesso allo storico.

## Migrazione e distribuzione

La release `202611050001-clinical-workspace.js` aggiunge nove tabelle tenant, colonne nullable di collegamento sulle valutazioni, `human_body_areas.evaluationId/symptom`, `user_scale_instances.humanBodyPointId`, `test_instances.humanBodyPointId/testSnapshot`, l'etichetta `UNSPECIFIED` dell'enum Observation e il ruolo `PERSONAL_TRAINER` agli enum pubblici. La gravità dei sintomi può essere null; non vengono aggiornati i valori storici. Le nuove relazioni conservano i dati e non introducono cancellazioni a cascata. Provisioning dei nuovi tenant e riconciliazione dei tenant creati dalla versione precedente usano la stessa migrazione.

La normale procedura di distribuzione del repository richiede build, `db:migrate`, controllo readiness e avvio. Questa implementazione non ha eseguito migrazioni sull'ambiente corrente. Prima della distribuzione verificare la release su un PostgreSQL isolato, con dati fittizi: migrazione ripetuta, nuovo tenant, riconciliazione, concorrenza, isolamento fra sedi, passaggio di giornata e pubblicazione/revoca. Il test runner esistente accetta soltanto `TEST_MIGRATIONS_DATABASE_URL` locale dedicato e non ripiega sul database ordinario.

Il ritorno operativo è la disabilitazione dei flag. La migration `down` rifiuta di eliminare dati clinici; la versione precedente del backend deve essere valutata rispetto alle regole di readiness e provisioning, non avviata forzando i controlli.

## Verifica automatica

I test in `src/modules/clinical/tests` verificano policy, ACL correnti, lock giornaliero, snapshot delle sedute, versioni dei programmi, idempotenza, assenza/zero, riuso delle misure importate, revisione documentale, flag on/off e query di migrazione. I test di migrazione senza PostgreSQL verificano sequenza, marcatori, idempotenza, provisioning e rifiuto di schemi invalidi; non sostituiscono l'esecuzione reale del DDL.

Comandi: `npm run lint`, `npm run test:clinical`, `npm run test:database`, `npm run build`. I test legacy dedicati a valutazioni, misure e body map restano separati. La verifica visuale del frontend e i test E2E con un ambiente migrato sono controlli distinti dai test unitari.

## Integrazioni successive: piano separato

Le capability `ai`, `dictation` e `directDevices` restano false. Le interfacce `ClinicalExtractionAdapter`, `ClinicalIntegrationProposal` e `ClinicalDeviceAdapter` descrivono il confine futuro, senza attivare provider, chiamate esterne o completamenti clinici automatici.

1. **Importazione assistita di documenti e referti.** Definire formati e provider, conservare originale e versione dell'estrattore, proporre campi con fonte e stato `PENDING`. La revisione umana accetta o rifiuta ogni proposta prima di creare dati clinici. Una proposta non completa una diagnosi o una misurazione.
2. **Dettatura e sintesi.** Definire consenso, registrazione, conservazione e trattamento dei dati. Mostrare trascrizione e modifiche proposte prima della conferma. Non trasformare omissioni o negazioni in risultati precompilati.
3. **Dispositivi diretti.** Definire contratto per dispositivo, mapping unità/lati/protocolli, credenziali tenant, deduplicazione dell'acquisizione e test con payload reali anonimizzati. Ogni risultato entra nell'ingestion canonica `Observation`, con file e provenienza verificabili.
4. **Abilitazione controllata.** Ogni connettore richiede flag dedicato, test di autorizzazione/revoca, osservabilità priva di contenuto clinico nei log e percorso di disattivazione che lasci consultabile lo storico.

Prescrizioni elettroniche pubbliche, telemedicina, elaborazione video automatica, OCR e diagnosi automatica non sono implementati da questo rilascio.
## Movimento descrittivo V1 — 29 novembre 2026

La capability additiva `findingSchemas.movement: 1` annuncia il contratto `FINDING.data.movement`. La nuova raccolta usa gli endpoint dei finding e le policy esistenti: problema e valutazione autorizzati, bozza, autore, blocco giornaliero, versione concorrente, audit e idempotenza della creazione. Non richiede nuove tabelle o migrazioni e non attiva i flag del modulo.

Il contratto conserva gesto/catalogo, variante, fase facoltativa, segmento facoltativo dell'atlante `clinical-body-v1`, categoria, risposta e condizioni. Fase/sede assenti non significano intero movimento. I risultati sono descrittivi: non accettano intensità, collegamenti quantitativi o ancore del vecchio bodyPoint e non generano Observation. Il finding ordinario resta invariato. Passare da finding ordinario a movimento, togliere movement o riscrivere una sua versione futura viene rifiutato: occorre una raccolta distinta.

Distribuire il backend prima del frontend; i client leggono la capability e non propongono il nuovo salvataggio su un server precedente. La lettura degli eventuali dati di versione futura rimane possibile, la modifica no. Le ancore 3D, le serie quantitative e la comparabilità del movimento richiedono un incremento distinto. Le verifiche di policy e workflow usano database simulato e non attestano un ambiente migrato o un collaudo clinico.

## Dolore per contesto V1 — 29 novembre 2026

La capability additiva facoltativa `findingSchemas.pain: 1` abilita una rilevazione rapida per FINDING negli endpoint esistenti. Il dato `pain` distingue adesso, riposo, attività e peggiore nel periodo, con fonte esplicita, data clinica YYYY-MM-DD e sede indipendente del catalogo `clinical-body-v1`. Attività e descrizione periodo hanno massimo 240 caratteri. La fonte è obbligatoria; data, contesto e sede non sono precompilati. Non vengono aggiunti i dettagli generali del sintomo, che appartengono al problema. Non servono migrazioni, nuovi endpoint, flag o cambi d'ambiente.

Il codice è `pain_nrs`, scala `0_10`, intensità intera 0–10. Il numero è ammesso con PRESENT o ABSENT solo se zero. UNKNOWN indica intensità sconosciuta ed è compatibile con PRESENT, UNCERTAIN o NOT_ASSESSABLE, senza dedurre presenza/assenza del dolore. NOT_PERFORMED vale solo per ACTIVITY con NOT_COLLECTED o NOT_ASSESSABLE. Motivo e numero sono alternativi. Non sono ammessi i campi generici region, method, unit o bodyPoint: sede e protocollo hanno un unico contratto. I campi non raccolti del contesto si omettono.

Le raccolte parziali sono conservate nel finding. L'Observation canonica `clinical.pain_nrs`, unità `score/10`, protocollo `PAIN_NRS_V1`, nasce solo con numero, data e contesto: ACTIVITY richiede descrizione, WORST un periodo e OTHER la descrizione del periodo. La data clinica viene rappresentata a mezzanotte UTC con `clinicalDatePrecision: DAY`; l'orario non è una rilevazione e non va mostrato come tale. Il client omette observationId; il server restituisce il proprio collegamento derivato. Le misure importate o preesistenti non vengono collegate al nuovo contratto dal client.

I metadata `painContext` e le serie di andamento espongono schemaVersion, problemId, location (regionId/atlasVersion), side, source, contextType, activity, timeframe, periodText, con null per le dimensioni non raccolte. La chiave distingue tutte queste dimensioni; senza problema o sede include l'ID Observation per non equiparare contesti ignoti. observedOn non entra nella chiave, permettendo trend tra giorni diversi. Le serie ordinarie conservano forma e chiave esistenti.

Correggere numero, data o descrittore invalida la misura precedente con motivazione e collegamento di supersessione. Passare a dato mancante o contesto incompleto ritira la misura attiva conservando il finding parziale. Modificare solo note/titolo riusa la misura anche con riordino delle proprietà JSONB. L'annullamento usa il ritiro esistente. Bozze, autore, idempotenza, conflitto versione, appartenenza al percorso e blocchi giornalieri restano quelli correnti. Dolore, movimento e finding generici non si convertono tra loro. Versioni future, cataloghi o campi sconosciuti vengono conservati in lettura e bloccati in modifica/conferma/annullamento.

Distribuire prima il backend, poi il frontend che controlla la capability. La disattivazione del modulo conserva lo storico leggibile secondo le autorizzazioni esistenti. I test usano persistenza simulata: non attestano un collaudo con database reale né una validazione clinica.
