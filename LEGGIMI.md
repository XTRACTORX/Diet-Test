# Dieta: come metterla sui telefoni (gratis)

## 1. Pubblicala con GitHub Pages (una volta sola)
1. Crea un account su github.com e un nuovo repository **pubblico**, per esempio `dieta`.
2. "Add file" → "Upload files": carica tutti i file di questa cartella, poi "Commit changes".
3. Settings → Pages → Source: "Deploy from a branch", Branch: `main`, cartella `/ (root)` → Save.
4. Dopo un paio di minuti l'app è su `https://TUONOME.github.io/dieta/`.

Pubblico è solo il codice. Diario, scheda e API key restano su ciascun telefono.

## 2. Installala
- **Android (Chrome):** apri l'indirizzo → menu ⋮ → "Installa app" o "Aggiungi a schermata Home".
- **iPhone (Safari):** apri l'indirizzo → Condividi → "Aggiungi alla schermata Home".

Installala **prima** di inserire i dati e usala sempre dall'icona: su iPhone l'icona e Safari hanno memorie separate.

## 3. Collega l'IA (facoltativo, ognuno con la sua chiave)
**Gemini (consigliato per non pagare):** vai su aistudio.google.com → "Get API key", copia la chiave,
nell'app: Opzioni → Google Gemini → incolla → "Prova il collegamento".
Il piano gratuito ha limiti di utilizzo e Google può usare foto e testi inviati per migliorare i suoi prodotti.

**DeepSeek (a pagamento):** di norma rifiuta le chiamate dirette dal browser. Serve un ponte:
1. Account gratuito su cloudflare.com → Workers & Pages → crea un Worker.
2. "Edit code": sostituisci tutto con `ponte-deepseek-worker.js`, metti in `SITO` il tuo indirizzo
   (`https://TUONOME.github.io`, senza `/dieta/`) → Deploy.
3. Nell'app: Opzioni → DeepSeek → in "Indirizzo" incolla l'URL del Worker, poi la chiave.

## Funzioni veloci
- **Pasti:** "Recenti" e "I miei pasti" quando aggiungi un cibo; "Salva pasto" nel diario; "Copia un giorno".
- **Peso:** scheda "Andamento". La tendenza compare con almeno 4 pesate su 2 settimane.
- **Prodotti confezionati:** "Prodotti" → cerca per nome e marca, oppure codice a barre (fotocamera, foto o numero). La ricerca tollera errori di battitura e spazi sbagliati;
  le foto ci sono solo se qualcuno le ha caricate su Open Food Facts. Serve internet, tranne per i prodotti già salvati.
  Se il prodotto manca, inserisci i valori a mano o fotografa l'etichetta (con l'IA).
- **Cosa mi manca:** nel diario. I suggerimenti funzionano anche senza IA.

- **Da dove viene:** tocca un nutriente (nel diario o nella media settimanale) per vedere quali cibi lo portano.
- **Gruppi di alimenti:** frutta e verdura contano nel voto (almeno 400 g al giorno). In "Andamento" trovi le porzioni
  settimanali di legumi, pesce, carne rossa e salumi. Per i cibi creati da te scegli il "Gruppo di alimenti".
- **Ricette tue:** scheda "Cibi". Metti gli ingredienti a crudo e, se puoi, il peso del piatto cotto; poi registri i grammi del piatto.
- **Acqua (facoltativa):** si attiva in Opzioni. Anche spenta, il diario mostra l'acqua stimata di cibi e bevande.
- **Backup:** dopo qualche giorno di uso l'app ti ricorda di esportare i dati, al massimo ogni due settimane.

## Palestra (facoltativa)
Si attiva in Opzioni → Palestra e compare una voce nella barra in basso.
- **Scheda:** importala con l'IA da foto, PDF (solo con Gemini) o testo incollato, controlla e salva; oppure scrivila a mano.
- **Muscoli:** serie a settimana per muscolo (1 per il principale, mezza per chi aiuta). Riferimenti: tutti i grandi gruppi
  almeno 2 volte a settimana (OMS); circa 10 serie per muscolo per la crescita (ACSM 2026).
- **Figura di ogni esercizio:** rosso il muscolo che lavora di più, giallo quelli che aiutano (il catalogo distingue
  solo questi due livelli).
- **Cosa aggiungere:** in "Muscoli" l'app propone esercizi per ciò che manca al tuo obiettivo, secondo gli attrezzi
  che hai; in più puoi chiedere all'IA.
- **Calorie:** stima da tabelle MET (Compendium of Physical Activities 2024) con il tuo peso, riposo compreso.
  Non vengono aggiunte a quelle del giorno, perché il livello di attività le conta già.
- **Esercizi:** 897, da free-exercise-db (pubblico dominio). Nomi tradotti in italiano. Istruzioni
  in italiano per 337 esercizi (compresi i più comuni), senza usare l'IA; gli altri per ora sono in inglese.
  Il tasto Italiano/English sopra le istruzioni cambia lingua. Le foto richiedono internet.

## Impegno IA
Accanto a ogni richiesta all'IA c'è "🧠 Impegno IA": vale solo per quella funzione e viene ricordato.
"Predefinito" lascia decidere al modello (con DeepSeek usa il valore scelto nelle Opzioni). Più impegno di solito
significa risposte più lente e più consumo. Se un modello non accetta la scelta, l'app riprova senza e ti avvisa.

## Se la ricerca per nome non risponde
Open Food Facts spesso la blocca alle app nel browser. Il codice a barre funziona lo stesso.
Per attivare la ricerca (gratis, vale per tutti e due):
1. Account gratuito su cloudflare.com → Workers & Pages → crea un Worker (o apri quello già usato per DeepSeek).
2. "Edit code": sostituisci tutto con `ponte-deepseek-worker.js`, metti in `SITO` il tuo indirizzo
   (solo `https://TUONOME.github.io`) → Deploy.
3. Nell'app: Opzioni → Ricerca prodotti → incolla l'URL del Worker → Salva.
   Se usi già il ponte per DeepSeek, ti basta il punto 2.

## Da sapere
- **Backup:** Opzioni → "Esporta i dati", ogni tanto. Cancellando i dati del browser si perde tutto.
- **Foto:** i grammi stimati possono sbagliare di parecchio. Controllali sempre.
- **Sale e olio:** vanno registrati, altrimenti sale, grassi e calorie risultano più bassi del vero.
- **Voti:** stime per adulti sani. Non valgono in gravidanza o allattamento e non sostituiscono un medico o un dietista.
  Un giorno solo dice poco: per vitamine e minerali guarda la media in "Andamento".
- **Come si calcola:** calorie con Mifflin-St Jeor (Katch-McArdle solo se la massa grassa è misurata);
  fabbisogni EFSA; carboidrati 45-60% e grassi 20-35% delle calorie; zuccheri liberi sotto il 10% (OMS),
  senza contare frutta, verdura e latte; sale entro 5 g (OMS, pari ai 2 g di sodio EFSA); frutta e verdura
  almeno 400 g (OMS); acqua totale 2,5 l uomini e 2 l donne (EFSA). Le porzioni settimanali seguono
  le indicazioni italiane (SINU, CREA).
- **Dati dei cibi:** Anses, tabella Ciqual 2025 (Francia, Licence Ouverte, ciqual.anses.fr). Dove manca un dato
  o un alimento, USDA FoodData Central (pubblico dominio). Sono medie: per prodotti di marca usa l'etichetta.
  Il prosciutto cotto ha macro e sodio di tabelle italiane; Parmigiano e Grana l'acqua dichiarata dal consorzio
  o stimata. Il pane carasau ha valori approssimativi.
- **Prodotti confezionati:** dati di Open Food Facts (openfoodfacts.org, licenza ODbL), inseriti da volontari.
- **Lettore di codici:** ZXing (licenza Apache 2.0).
- **Versione 2.6:** c'è un file nuovo, `exercises-it.json`: va caricato insieme agli altri.
- **Aggiornamenti:** ricarica i file modificati nello stesso repository; l'app si aggiorna alla riapertura.
