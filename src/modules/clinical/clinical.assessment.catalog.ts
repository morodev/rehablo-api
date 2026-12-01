// Generated from the shared clinical-assessment-catalog.json. Do not edit by hand.
export default {
  "schemaVersion": 1,
  "schemas": {
    "evaluationContext": {
      "scope": "FINDING",
      "label": "Ambiti e motivo dell’accesso",
      "icon": "event_note",
      "groups": [
        {
          "title": "Ambiti della valutazione",
          "fields": [
            {
              "key": "domains",
              "label": "Quali ambiti riguardano la valutazione?",
              "type": "multi",
              "options": [
                {
                  "value": "MUSCULOSKELETAL",
                  "label": "Muscoloscheletrico",
                  "icon": "directions_walk"
                },
                {
                  "value": "NEUROLOGICAL",
                  "label": "Neurologico",
                  "icon": "graphic_eq"
                },
                {
                  "value": "RESPIRATORY",
                  "label": "Cardiorespiratorio",
                  "icon": "favorite"
                },
                {
                  "value": "PELVIC",
                  "label": "Pavimento pelvico",
                  "icon": "accessibility_new"
                },
                {
                  "value": "VESTIBULAR",
                  "label": "Vestibolare",
                  "icon": "balance"
                },
                {
                  "value": "GENERAL",
                  "label": "Altro / da definire",
                  "icon": "layers"
                }
              ]
            }
          ]
        },
        {
          "title": "Motivo dell’accesso",
          "fields": [
            {
              "key": "reason",
              "label": "Motivo dell’accesso",
              "type": "choice",
              "options": [
                {
                  "value": "SYMPTOM",
                  "label": "Dolore o sintomo"
                },
                {
                  "value": "TRAUMA",
                  "label": "Trauma recente"
                },
                {
                  "value": "SURGERY",
                  "label": "Post-operatorio"
                },
                {
                  "value": "FUNCTIONAL",
                  "label": "Limitazione funzionale"
                },
                {
                  "value": "PREVENTION",
                  "label": "Prevenzione / performance"
                },
                {
                  "value": "DIZZINESS",
                  "label": "Vertigini / instabilità"
                },
                {
                  "value": "FALLS",
                  "label": "Cadute"
                },
                {
                  "value": "FOLLOWUP",
                  "label": "Controllo"
                },
                {
                  "value": "BREATHLESSNESS",
                  "label": "Affanno / sforzo"
                },
                {
                  "value": "RECOVERY",
                  "label": "Recupero dopo ricovero"
                }
              ]
            }
          ]
        },
        {
          "title": "Fonte, data e note",
          "fields": [
            {
              "key": "source",
              "label": "Fonte della raccolta",
              "type": "choice",
              "options": [
                {
                  "value": "PATIENT",
                  "label": "Paziente",
                  "icon": "person"
                },
                {
                  "value": "CAREGIVER",
                  "label": "Caregiver",
                  "icon": "supervisor_account"
                },
                {
                  "value": "PROFESSIONAL",
                  "label": "Professionista",
                  "icon": "medical_services"
                },
                {
                  "value": "DOCUMENT",
                  "label": "Documento",
                  "icon": "description"
                }
              ]
            },
            {
              "key": "reviewedOn",
              "label": "Data della raccolta",
              "type": "date"
            },
            {
              "key": "notes",
              "label": "Note della raccolta",
              "type": "textarea",
              "maxLength": 4000
            }
          ],
          "collapsed": true
        }
      ],
      "description": "Contesto della valutazione corrente. Gli ambiti possono essere multipli e rimangono distinti dai problemi e dai loro sintomi."
    },
    "swelling": {
      "scope": "PROBLEM",
      "label": "Gonfiore",
      "icon": "water_drop",
      "groups": [
        {
          "title": "Misura rapida",
          "fields": [
            {
              "key": "state",
              "label": "Stato della raccolta",
              "type": "choice",
              "options": [
                {
                  "value": "PRESENT",
                  "label": "Presente",
                  "icon": "check"
                },
                {
                  "value": "ABSENT",
                  "label": "Assente, verificato",
                  "icon": "close"
                },
                {
                  "value": "UNCERTAIN",
                  "label": "Da chiarire",
                  "icon": "help_outline"
                },
                {
                  "value": "NOT_COLLECTED",
                  "label": "Non raccolto",
                  "icon": "pending"
                }
              ]
            },
            {
              "key": "intensity",
              "label": "Quanto gonfiore percepisce adesso? · 0–10",
              "type": "scale",
              "min": 0,
              "max": 10,
              "inactiveWhen": [
                {
                  "key": "intensityReason",
                  "values": [
                    "UNKNOWN"
                  ]
                }
              ]
            },
            {
              "key": "intensityReason",
              "label": "Risposta sull’intensità",
              "type": "choice",
              "options": [
                {
                  "value": "UNKNOWN",
                  "label": "Non sa"
                }
              ]
            }
          ],
          "description": "La percezione riferita rimane distinta dalla circonferenza e dai rilievi del professionista."
        },
        {
          "title": "Esordio e andamento",
          "fields": [
            {
              "key": "onsetRecall",
              "label": "Quando è iniziato?",
              "type": "choice",
              "options": [
                {
                  "value": "KNOWN",
                  "label": "Data / periodo"
                },
                {
                  "value": "WITH_PAIN",
                  "label": "Insieme al dolore"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non ricorda"
                }
              ],
              "tone": "onset"
            },
            {
              "key": "onset",
              "label": "Data o periodo riferito",
              "type": "text",
              "maxLength": 4000,
              "inactiveWhen": [
                {
                  "key": "onsetRecall",
                  "values": [
                    "UNKNOWN"
                  ]
                }
              ]
            },
            {
              "key": "trend",
              "label": "Come sta evolvendo?",
              "type": "choice",
              "options": [
                {
                  "value": "IMPROVING",
                  "label": "Migliora"
                },
                {
                  "value": "STABLE",
                  "label": "Stabile"
                },
                {
                  "value": "WORSENING",
                  "label": "Peggiora"
                },
                {
                  "value": "VARIABLE",
                  "label": "Variabile"
                }
              ],
              "tone": "trend"
            },
            {
              "key": "onsetPrecision",
              "label": "Precisione del periodo",
              "type": "text",
              "maxLength": 4000
            }
          ]
        },
        {
          "title": "Comparsa e sollievo",
          "fields": [
            {
              "key": "onsetRelation",
              "label": "Rispetto al dolore",
              "type": "choice",
              "options": [
                {
                  "value": "BEFORE",
                  "label": "Prima"
                },
                {
                  "value": "TOGETHER",
                  "label": "Insieme"
                },
                {
                  "value": "AFTER",
                  "label": "Dopo"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non ricorda"
                }
              ],
              "tone": "onset"
            },
            {
              "key": "timing",
              "label": "Quando compare?",
              "type": "multi",
              "options": [
                {
                  "value": "AFTER_ACTIVITY",
                  "label": "Dopo attività"
                },
                {
                  "value": "EVENING",
                  "label": "Fine giornata"
                },
                {
                  "value": "MORNING",
                  "label": "Al risveglio"
                },
                {
                  "value": "ALWAYS",
                  "label": "Sempre"
                },
                {
                  "value": "OTHER",
                  "label": "Altro"
                },
                {
                  "value": "AFTER_REST",
                  "label": "Dopo il riposo · raccolta precedente",
                  "legacy": true
                }
              ],
              "tone": "situation"
            },
            {
              "key": "timingOther",
              "label": "Altra situazione",
              "type": "text",
              "maxLength": 4000,
              "showWhen": [
                {
                  "key": "timing",
                  "values": [
                    "OTHER"
                  ]
                }
              ]
            },
            {
              "key": "relief",
              "label": "Cosa dà sollievo?",
              "type": "multi",
              "options": [
                {
                  "value": "REST",
                  "label": "Riposo"
                },
                {
                  "value": "ELEVATION",
                  "label": "Arto sollevato"
                },
                {
                  "value": "OTHER",
                  "label": "Altro"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non sa"
                },
                {
                  "value": "POSITION",
                  "label": "Cambio posizione · raccolta precedente",
                  "legacy": true
                },
                {
                  "value": "MOVEMENT",
                  "label": "Movimento · raccolta precedente",
                  "legacy": true
                }
              ],
              "tone": "relief",
              "exclusiveValues": [
                "UNKNOWN"
              ]
            },
            {
              "key": "reliefOther",
              "label": "Altro sollievo",
              "type": "text",
              "maxLength": 4000,
              "showWhen": [
                {
                  "key": "relief",
                  "values": [
                    "OTHER"
                  ]
                }
              ]
            },
            {
              "key": "benefit",
              "label": "Beneficio riferito",
              "type": "textarea",
              "maxLength": 4000
            }
          ]
        },
        {
          "title": "Frequenza e attività",
          "fields": [
            {
              "key": "frequency",
              "label": "Frequenza",
              "type": "choice",
              "options": [
                {
                  "value": "INTERMITTENT",
                  "label": "Intermittente"
                },
                {
                  "value": "CONTINUOUS",
                  "label": "Continuo"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non sa"
                }
              ]
            },
            {
              "key": "durationState",
              "label": "Durata riferita",
              "type": "choice",
              "options": [
                {
                  "value": "ENDED",
                  "label": "Episodio terminato"
                },
                {
                  "value": "ONGOING",
                  "label": "Ancora presente"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non sa"
                },
                {
                  "value": "KNOWN",
                  "label": "Durata nota · raccolta precedente",
                  "legacy": true
                },
                {
                  "value": "VARIABLE",
                  "label": "Durata variabile · raccolta precedente",
                  "legacy": true
                }
              ]
            },
            {
              "key": "durationValue",
              "label": "Durata",
              "type": "number",
              "min": 0,
              "inactiveWhen": [
                {
                  "key": "durationState",
                  "values": [
                    "UNKNOWN",
                    "VARIABLE"
                  ]
                },
                {
                  "key": "frequency",
                  "values": [
                    "CONTINUOUS"
                  ]
                },
                {
                  "key": "timing",
                  "values": [
                    "ALWAYS"
                  ]
                }
              ]
            },
            {
              "key": "durationUnit",
              "label": "Unità della durata",
              "type": "choice",
              "options": [
                {
                  "value": "MIN",
                  "label": "min"
                },
                {
                  "value": "H",
                  "label": "ore"
                }
              ],
              "inactiveWhen": [
                {
                  "key": "durationState",
                  "values": [
                    "UNKNOWN",
                    "VARIABLE"
                  ]
                },
                {
                  "key": "frequency",
                  "values": [
                    "CONTINUOUS"
                  ]
                },
                {
                  "key": "timing",
                  "values": [
                    "ALWAYS"
                  ]
                }
              ]
            },
            {
              "key": "context",
              "label": "Contesto",
              "type": "textarea",
              "maxLength": 4000
            },
            {
              "key": "impact",
              "label": "Attività limitate",
              "type": "textarea",
              "maxLength": 4000
            },
            {
              "key": "associatedSymptoms",
              "label": "Sintomi associati riferiti",
              "type": "textarea",
              "maxLength": 4000
            },
            {
              "key": "extent",
              "label": "Descrizione qualitativa precedente",
              "type": "choice",
              "options": [
                {
                  "value": "MILD",
                  "label": "Lieve"
                },
                {
                  "value": "MODERATE",
                  "label": "Moderato"
                },
                {
                  "value": "MARKED",
                  "label": "Marcato"
                },
                {
                  "value": "VARIABLE",
                  "label": "Variabile"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non sa"
                }
              ]
            }
          ],
          "collapsed": true
        },
        {
          "title": "Fonte, data e note",
          "fields": [
            {
              "key": "source",
              "label": "Fonte della raccolta",
              "type": "choice",
              "options": [
                {
                  "value": "PATIENT",
                  "label": "Paziente",
                  "icon": "person"
                },
                {
                  "value": "CAREGIVER",
                  "label": "Caregiver",
                  "icon": "supervisor_account"
                },
                {
                  "value": "PROFESSIONAL",
                  "label": "Professionista",
                  "icon": "medical_services"
                },
                {
                  "value": "DOCUMENT",
                  "label": "Documento",
                  "icon": "description"
                }
              ]
            },
            {
              "key": "reviewedOn",
              "label": "Data della raccolta",
              "type": "date"
            },
            {
              "key": "notes",
              "label": "Note della raccolta",
              "type": "textarea",
              "maxLength": 4000
            }
          ],
          "collapsed": true
        }
      ]
    },
    "swellingReported": {
      "scope": "PROBLEM",
      "label": "Contributo riferito",
      "icon": "record_voice_over",
      "groups": [
        {
          "title": "Contributo riferito",
          "fields": [
            {
              "key": "state",
              "label": "Esito",
              "type": "choice",
              "options": [
                {
                  "value": "PRESENT",
                  "label": "Presente",
                  "icon": "check"
                },
                {
                  "value": "ABSENT",
                  "label": "Assente, verificato",
                  "icon": "close"
                },
                {
                  "value": "UNCERTAIN",
                  "label": "Da chiarire",
                  "icon": "help_outline"
                },
                {
                  "value": "NOT_COLLECTED",
                  "label": "Non raccolto",
                  "icon": "pending"
                }
              ]
            },
            {
              "key": "note",
              "label": "Descrizione del contributo",
              "type": "textarea",
              "maxLength": 4000
            }
          ]
        },
        {
          "title": "Fonte e data proprie",
          "fields": [
            {
              "key": "source",
              "label": "Fonte di questo contributo",
              "type": "choice",
              "options": [
                {
                  "value": "PATIENT",
                  "label": "Paziente",
                  "icon": "person"
                },
                {
                  "value": "CAREGIVER",
                  "label": "Caregiver",
                  "icon": "supervisor_account"
                },
                {
                  "value": "PROFESSIONAL",
                  "label": "Professionista",
                  "icon": "medical_services"
                },
                {
                  "value": "DOCUMENT",
                  "label": "Documento",
                  "icon": "description"
                }
              ]
            },
            {
              "key": "reviewedOn",
              "label": "Data del contributo",
              "type": "date"
            }
          ]
        }
      ]
    },
    "swellingObserved": {
      "scope": "PROBLEM",
      "label": "Osservazione del gonfiore",
      "icon": "visibility",
      "groups": [
        {
          "title": "Osservazione del gonfiore",
          "fields": [
            {
              "key": "state",
              "label": "Esito",
              "type": "choice",
              "options": [
                {
                  "value": "PRESENT",
                  "label": "Presente",
                  "icon": "check"
                },
                {
                  "value": "ABSENT",
                  "label": "Assente, verificato",
                  "icon": "close"
                },
                {
                  "value": "UNCERTAIN",
                  "label": "Non valutabile",
                  "icon": "help_outline"
                },
                {
                  "value": "NOT_COLLECTED",
                  "label": "Non raccolto",
                  "icon": "pending"
                }
              ]
            },
            {
              "key": "note",
              "label": "Descrizione del contributo",
              "type": "textarea",
              "maxLength": 4000
            }
          ]
        },
        {
          "title": "Fonte e data proprie",
          "fields": [
            {
              "key": "source",
              "label": "Fonte di questo contributo",
              "type": "choice",
              "options": [
                {
                  "value": "PATIENT",
                  "label": "Paziente",
                  "icon": "person"
                },
                {
                  "value": "CAREGIVER",
                  "label": "Caregiver",
                  "icon": "supervisor_account"
                },
                {
                  "value": "PROFESSIONAL",
                  "label": "Professionista",
                  "icon": "medical_services"
                },
                {
                  "value": "DOCUMENT",
                  "label": "Documento",
                  "icon": "description"
                }
              ]
            },
            {
              "key": "reviewedOn",
              "label": "Data del contributo",
              "type": "date"
            }
          ]
        }
      ]
    },
    "swellingPalpated": {
      "scope": "PROBLEM",
      "label": "Palpazione del gonfiore",
      "icon": "front_hand",
      "groups": [
        {
          "title": "Palpazione del gonfiore",
          "fields": [
            {
              "key": "state",
              "label": "Esito",
              "type": "choice",
              "options": [
                {
                  "value": "PRESENT",
                  "label": "Presente",
                  "icon": "check"
                },
                {
                  "value": "ABSENT",
                  "label": "Assente, verificato",
                  "icon": "close"
                },
                {
                  "value": "UNCERTAIN",
                  "label": "Non valutabile",
                  "icon": "help_outline"
                },
                {
                  "value": "NOT_COLLECTED",
                  "label": "Non raccolto",
                  "icon": "pending"
                }
              ]
            },
            {
              "key": "note",
              "label": "Descrizione del contributo",
              "type": "textarea",
              "maxLength": 4000
            }
          ]
        },
        {
          "title": "Fonte e data proprie",
          "fields": [
            {
              "key": "source",
              "label": "Fonte di questo contributo",
              "type": "choice",
              "options": [
                {
                  "value": "PATIENT",
                  "label": "Paziente",
                  "icon": "person"
                },
                {
                  "value": "CAREGIVER",
                  "label": "Caregiver",
                  "icon": "supervisor_account"
                },
                {
                  "value": "PROFESSIONAL",
                  "label": "Professionista",
                  "icon": "medical_services"
                },
                {
                  "value": "DOCUMENT",
                  "label": "Documento",
                  "icon": "description"
                }
              ]
            },
            {
              "key": "reviewedOn",
              "label": "Data del contributo",
              "type": "date"
            }
          ]
        }
      ]
    },
    "swellingMeasured": {
      "scope": "PROBLEM",
      "label": "Circonferenza",
      "icon": "straighten",
      "groups": [
        {
          "title": "Misura collegata al gonfiore",
          "fields": [
            {
              "key": "right",
              "label": "Destra",
              "type": "number",
              "min": 0,
              "unit": "cm"
            },
            {
              "key": "left",
              "label": "Sinistra",
              "type": "number",
              "min": 0,
              "unit": "cm"
            },
            {
              "key": "landmark",
              "label": "Punto di repere",
              "type": "text",
              "maxLength": 4000
            },
            {
              "key": "method",
              "label": "Metodo / strumento",
              "type": "text",
              "maxLength": 4000
            },
            {
              "key": "position",
              "label": "Posizione",
              "type": "choice",
              "options": [
                {
                  "value": "SUPINE",
                  "label": "Supino"
                },
                {
                  "value": "PRONE",
                  "label": "Prono"
                },
                {
                  "value": "SITTING",
                  "label": "Seduto"
                },
                {
                  "value": "STANDING",
                  "label": "In piedi"
                },
                {
                  "value": "SIDE",
                  "label": "Decubito laterale"
                },
                {
                  "value": "OTHER",
                  "label": "Altra posizione"
                }
              ]
            }
          ]
        },
        {
          "title": "Fonte, data e note",
          "fields": [
            {
              "key": "source",
              "label": "Fonte della raccolta",
              "type": "choice",
              "options": [
                {
                  "value": "PATIENT",
                  "label": "Paziente",
                  "icon": "person"
                },
                {
                  "value": "CAREGIVER",
                  "label": "Caregiver",
                  "icon": "supervisor_account"
                },
                {
                  "value": "PROFESSIONAL",
                  "label": "Professionista",
                  "icon": "medical_services"
                },
                {
                  "value": "DOCUMENT",
                  "label": "Documento",
                  "icon": "description"
                }
              ]
            },
            {
              "key": "reviewedOn",
              "label": "Data della raccolta",
              "type": "date"
            },
            {
              "key": "notes",
              "label": "Note della raccolta",
              "type": "textarea",
              "maxLength": 4000
            }
          ],
          "collapsed": true
        }
      ],
      "description": "Gli stessi valori sono consultabili nel gonfiore e nell’esame obiettivo."
    },
    "paresthesia": {
      "scope": "PROBLEM",
      "label": "Parestesie",
      "icon": "bolt",
      "groups": [
        {
          "title": "Misura rapida",
          "fields": [
            {
              "key": "state",
              "label": "Stato della raccolta",
              "type": "choice",
              "options": [
                {
                  "value": "PRESENT",
                  "label": "Presente",
                  "icon": "check"
                },
                {
                  "value": "ABSENT",
                  "label": "Assente, verificato",
                  "icon": "close"
                },
                {
                  "value": "UNCERTAIN",
                  "label": "Da chiarire",
                  "icon": "help_outline"
                },
                {
                  "value": "NOT_COLLECTED",
                  "label": "Non raccolto",
                  "icon": "pending"
                }
              ]
            },
            {
              "key": "intensity",
              "label": "Quanto sono intense le parestesie adesso? · 0–10",
              "type": "scale",
              "min": 0,
              "max": 10,
              "inactiveWhen": [
                {
                  "key": "intensityReason",
                  "values": [
                    "UNKNOWN"
                  ]
                }
              ]
            },
            {
              "key": "intensityReason",
              "label": "Risposta sull’intensità",
              "type": "choice",
              "options": [
                {
                  "value": "UNKNOWN",
                  "label": "Non sa"
                }
              ]
            },
            {
              "key": "frequency",
              "label": "Negli ultimi 7 giorni",
              "type": "choice",
              "options": [
                {
                  "value": "INTERMITTENT",
                  "label": "Intermittente"
                },
                {
                  "value": "CONTINUOUS",
                  "label": "Continuo"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non sa"
                }
              ]
            },
            {
              "key": "episodes",
              "label": "Episodi negli ultimi 7 giorni",
              "type": "number",
              "min": 0,
              "integer": true,
              "inactiveWhen": [
                {
                  "key": "frequency",
                  "values": [
                    "CONTINUOUS",
                    "UNKNOWN"
                  ]
                }
              ]
            }
          ]
        },
        {
          "title": "Sensazione e durata",
          "fields": [
            {
              "key": "sensation",
              "label": "Che sensazione descrive?",
              "type": "multi",
              "options": [
                {
                  "value": "TINGLING",
                  "label": "Formicolio",
                  "icon": "blur_on"
                },
                {
                  "value": "PINS",
                  "label": "Punture",
                  "icon": "grain"
                },
                {
                  "value": "ELECTRIC",
                  "label": "Scossa",
                  "icon": "bolt"
                },
                {
                  "value": "OTHER",
                  "label": "Altro"
                }
              ]
            },
            {
              "key": "sensationOther",
              "label": "Altra sensazione",
              "type": "text",
              "maxLength": 4000,
              "showWhen": [
                {
                  "key": "sensation",
                  "values": [
                    "OTHER"
                  ]
                }
              ]
            },
            {
              "key": "durationState",
              "label": "Durata riferita",
              "type": "choice",
              "options": [
                {
                  "value": "KNOWN",
                  "label": "Nota"
                },
                {
                  "value": "VARIABLE",
                  "label": "Variabile"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non sa"
                }
              ]
            },
            {
              "key": "durationValue",
              "label": "Durata",
              "type": "number",
              "min": 0,
              "inactiveWhen": [
                {
                  "key": "durationState",
                  "values": [
                    "UNKNOWN",
                    "VARIABLE"
                  ]
                },
                {
                  "key": "frequency",
                  "values": [
                    "CONTINUOUS"
                  ]
                }
              ]
            },
            {
              "key": "durationUnit",
              "label": "Unità della durata",
              "type": "choice",
              "options": [
                {
                  "value": "MIN",
                  "label": "min"
                },
                {
                  "value": "H",
                  "label": "ore"
                }
              ],
              "inactiveWhen": [
                {
                  "key": "durationState",
                  "values": [
                    "UNKNOWN",
                    "VARIABLE"
                  ]
                },
                {
                  "key": "frequency",
                  "values": [
                    "CONTINUOUS"
                  ]
                }
              ]
            }
          ]
        },
        {
          "title": "Esordio e andamento",
          "fields": [
            {
              "key": "onsetRecall",
              "label": "Quando è iniziato?",
              "type": "choice",
              "options": [
                {
                  "value": "KNOWN",
                  "label": "Data / periodo"
                },
                {
                  "value": "WITH_PAIN",
                  "label": "Insieme al dolore"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non ricorda"
                }
              ],
              "tone": "onset"
            },
            {
              "key": "onset",
              "label": "Data o periodo riferito",
              "type": "text",
              "maxLength": 4000,
              "inactiveWhen": [
                {
                  "key": "onsetRecall",
                  "values": [
                    "UNKNOWN"
                  ]
                }
              ]
            },
            {
              "key": "trend",
              "label": "Come sta evolvendo?",
              "type": "choice",
              "options": [
                {
                  "value": "IMPROVING",
                  "label": "Migliora"
                },
                {
                  "value": "STABLE",
                  "label": "Stabile"
                },
                {
                  "value": "WORSENING",
                  "label": "Peggiora"
                },
                {
                  "value": "VARIABLE",
                  "label": "Variabile"
                }
              ],
              "tone": "trend"
            }
          ]
        },
        {
          "title": "Fattori e sintomi associati",
          "fields": [
            {
              "key": "triggers",
              "label": "Fattori scatenanti",
              "type": "textarea",
              "maxLength": 4000
            },
            {
              "key": "relief",
              "label": "Cosa dà sollievo",
              "type": "textarea",
              "maxLength": 4000
            },
            {
              "key": "reducedSensitivity",
              "label": "Riferisce sensibilità ridotta?",
              "type": "choice",
              "options": [
                {
                  "value": "YES",
                  "label": "Sì",
                  "icon": "check"
                },
                {
                  "value": "NO",
                  "label": "No",
                  "icon": "close"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non sa / non valutabile",
                  "icon": "help_outline"
                }
              ]
            },
            {
              "key": "distribution",
              "label": "Distribuzione riferita",
              "type": "textarea",
              "maxLength": 4000
            },
            {
              "key": "associated",
              "label": "Altri sintomi associati",
              "type": "textarea",
              "maxLength": 4000
            },
            {
              "key": "impact",
              "label": "Attività limitate",
              "type": "textarea",
              "maxLength": 4000
            }
          ],
          "collapsed": true
        },
        {
          "title": "Fonte, data e note",
          "fields": [
            {
              "key": "source",
              "label": "Fonte della raccolta",
              "type": "choice",
              "options": [
                {
                  "value": "PATIENT",
                  "label": "Paziente",
                  "icon": "person"
                },
                {
                  "value": "CAREGIVER",
                  "label": "Caregiver",
                  "icon": "supervisor_account"
                },
                {
                  "value": "PROFESSIONAL",
                  "label": "Professionista",
                  "icon": "medical_services"
                },
                {
                  "value": "DOCUMENT",
                  "label": "Documento",
                  "icon": "description"
                }
              ]
            },
            {
              "key": "reviewedOn",
              "label": "Data della raccolta",
              "type": "date"
            },
            {
              "key": "notes",
              "label": "Note della raccolta",
              "type": "textarea",
              "maxLength": 4000
            }
          ],
          "collapsed": true
        }
      ]
    },
    "givingWay": {
      "scope": "PROBLEM",
      "label": "Cedimento",
      "icon": "balance",
      "groups": [
        {
          "title": "Misura rapida",
          "fields": [
            {
              "key": "state",
              "label": "Stato della raccolta",
              "type": "choice",
              "options": [
                {
                  "value": "PRESENT",
                  "label": "Presente",
                  "icon": "check"
                },
                {
                  "value": "ABSENT",
                  "label": "Assente, verificato",
                  "icon": "close"
                },
                {
                  "value": "UNCERTAIN",
                  "label": "Da chiarire",
                  "icon": "help_outline"
                },
                {
                  "value": "NOT_COLLECTED",
                  "label": "Non raccolto",
                  "icon": "pending"
                }
              ]
            },
            {
              "key": "intensity",
              "label": "Quanta insicurezza percepisce adesso? · 0–10",
              "type": "scale",
              "min": 0,
              "max": 10,
              "inactiveWhen": [
                {
                  "key": "intensityReason",
                  "values": [
                    "UNKNOWN"
                  ]
                }
              ]
            },
            {
              "key": "intensityReason",
              "label": "Risposta sull’intensità",
              "type": "choice",
              "options": [
                {
                  "value": "UNKNOWN",
                  "label": "Non sa"
                }
              ]
            },
            {
              "key": "episodesReason",
              "label": "Ricorda il numero di episodi?",
              "type": "choice",
              "options": [
                {
                  "value": "KNOWN",
                  "label": "Numero noto"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non ricorda"
                }
              ]
            },
            {
              "key": "episodes",
              "label": "Cedimenti negli ultimi 7 giorni",
              "type": "number",
              "min": 0,
              "integer": true,
              "inactiveWhen": [
                {
                  "key": "episodesReason",
                  "values": [
                    "UNKNOWN"
                  ]
                }
              ]
            }
          ]
        },
        {
          "title": "Cosa succede",
          "fields": [
            {
              "key": "phenomenon",
              "label": "Fenomeno riferito",
              "type": "choice",
              "options": [
                {
                  "value": "GIVING_WAY",
                  "label": "Cedimento"
                },
                {
                  "value": "INSECURITY",
                  "label": "Insicurezza"
                },
                {
                  "value": "BALANCE_LOSS",
                  "label": "Perdita di equilibrio"
                },
                {
                  "value": "OTHER",
                  "label": "Altro"
                }
              ]
            },
            {
              "key": "phenomenonOther",
              "label": "Altro fenomeno",
              "type": "text",
              "maxLength": 4000,
              "showWhen": [
                {
                  "key": "phenomenon",
                  "values": [
                    "OTHER"
                  ]
                }
              ]
            },
            {
              "key": "gestures",
              "label": "Durante quale gesto?",
              "type": "multi",
              "options": [
                {
                  "value": "WALKING",
                  "label": "Cammino"
                },
                {
                  "value": "STAIRS",
                  "label": "Scale"
                },
                {
                  "value": "TURNING",
                  "label": "Cambio direzione"
                },
                {
                  "value": "LANDING",
                  "label": "Atterraggio"
                },
                {
                  "value": "OTHER",
                  "label": "Altro"
                }
              ],
              "tone": "situation"
            },
            {
              "key": "gestureOther",
              "label": "Altro gesto",
              "type": "text",
              "maxLength": 4000,
              "showWhen": [
                {
                  "key": "gestures",
                  "values": [
                    "OTHER"
                  ]
                }
              ]
            },
            {
              "key": "falls",
              "label": "Cadute associate?",
              "type": "choice",
              "options": [
                {
                  "value": "YES",
                  "label": "Sì",
                  "icon": "check"
                },
                {
                  "value": "NO",
                  "label": "No",
                  "icon": "close"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non sa / non valutabile",
                  "icon": "help_outline"
                }
              ]
            },
            {
              "key": "nearFalls",
              "label": "Quasi cadute?",
              "type": "choice",
              "options": [
                {
                  "value": "YES",
                  "label": "Sì",
                  "icon": "check"
                },
                {
                  "value": "NO",
                  "label": "No",
                  "icon": "close"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non sa / non valutabile",
                  "icon": "help_outline"
                }
              ]
            }
          ]
        },
        {
          "title": "Esordio e andamento",
          "fields": [
            {
              "key": "onsetRecall",
              "label": "Quando è iniziato?",
              "type": "choice",
              "options": [
                {
                  "value": "KNOWN",
                  "label": "Data / periodo"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non ricorda"
                }
              ],
              "tone": "onset"
            },
            {
              "key": "onset",
              "label": "Data o periodo riferito",
              "type": "text",
              "maxLength": 4000,
              "inactiveWhen": [
                {
                  "key": "onsetRecall",
                  "values": [
                    "UNKNOWN"
                  ]
                }
              ]
            },
            {
              "key": "trend",
              "label": "Come sta evolvendo?",
              "type": "choice",
              "options": [
                {
                  "value": "IMPROVING",
                  "label": "Migliora"
                },
                {
                  "value": "STABLE",
                  "label": "Stabile"
                },
                {
                  "value": "WORSENING",
                  "label": "Peggiora"
                },
                {
                  "value": "VARIABLE",
                  "label": "Variabile"
                }
              ],
              "tone": "trend"
            }
          ]
        },
        {
          "title": "Recupero e impatto",
          "fields": [
            {
              "key": "lastEpisode",
              "label": "Ultimo episodio riferito",
              "type": "text",
              "maxLength": 4000
            },
            {
              "key": "associatedPain",
              "label": "Dolore associato?",
              "type": "choice",
              "options": [
                {
                  "value": "YES",
                  "label": "Sì",
                  "icon": "check"
                },
                {
                  "value": "NO",
                  "label": "No",
                  "icon": "close"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non sa / non valutabile",
                  "icon": "help_outline"
                }
              ]
            },
            {
              "key": "recovery",
              "label": "Come recupera dopo un episodio",
              "type": "textarea",
              "maxLength": 4000
            },
            {
              "key": "avoidedActivities",
              "label": "Attività evitate",
              "type": "textarea",
              "maxLength": 4000
            }
          ],
          "collapsed": true
        },
        {
          "title": "Fonte, data e note",
          "fields": [
            {
              "key": "source",
              "label": "Fonte della raccolta",
              "type": "choice",
              "options": [
                {
                  "value": "PATIENT",
                  "label": "Paziente",
                  "icon": "person"
                },
                {
                  "value": "CAREGIVER",
                  "label": "Caregiver",
                  "icon": "supervisor_account"
                },
                {
                  "value": "PROFESSIONAL",
                  "label": "Professionista",
                  "icon": "medical_services"
                },
                {
                  "value": "DOCUMENT",
                  "label": "Documento",
                  "icon": "description"
                }
              ]
            },
            {
              "key": "reviewedOn",
              "label": "Data della raccolta",
              "type": "date"
            },
            {
              "key": "notes",
              "label": "Note della raccolta",
              "type": "textarea",
              "maxLength": 4000
            }
          ],
          "collapsed": true
        }
      ]
    },
    "lockingBlock": {
      "scope": "PROBLEM",
      "label": "Blocco",
      "icon": "lock",
      "groups": [
        {
          "title": "Blocco riferito",
          "fields": [
            {
              "key": "state",
              "label": "Stato della raccolta",
              "type": "choice",
              "options": [
                {
                  "value": "PRESENT",
                  "label": "Presente",
                  "icon": "check"
                },
                {
                  "value": "ABSENT",
                  "label": "Assente, verificato",
                  "icon": "close"
                },
                {
                  "value": "UNCERTAIN",
                  "label": "Da chiarire",
                  "icon": "help_outline"
                },
                {
                  "value": "NOT_COLLECTED",
                  "label": "Non raccolto",
                  "icon": "pending"
                }
              ]
            },
            {
              "key": "activity",
              "label": "Attività di riferimento",
              "type": "text",
              "maxLength": 4000
            },
            {
              "key": "timeframe",
              "label": "Periodo della limitazione",
              "type": "choice",
              "options": [
                {
                  "value": "NOW",
                  "label": "Adesso"
                },
                {
                  "value": "H24",
                  "label": "Ultime 24 ore"
                },
                {
                  "value": "D7",
                  "label": "Ultimi 7 giorni"
                },
                {
                  "value": "OTHER",
                  "label": "Altro periodo"
                }
              ]
            },
            {
              "key": "periodText",
              "label": "Specifica il periodo",
              "type": "text",
              "maxLength": 4000,
              "showWhen": [
                {
                  "key": "timeframe",
                  "values": [
                    "OTHER"
                  ]
                }
              ]
            },
            {
              "key": "intensity",
              "label": "Quanto limita questa attività? · 0–10",
              "type": "scale",
              "min": 0,
              "max": 10,
              "inactiveWhen": [
                {
                  "key": "intensityReason",
                  "values": [
                    "UNKNOWN"
                  ]
                }
              ]
            },
            {
              "key": "intensityReason",
              "label": "Risposta sull’intensità",
              "type": "choice",
              "options": [
                {
                  "value": "UNKNOWN",
                  "label": "Non sa"
                }
              ]
            },
            {
              "key": "episodesReason",
              "label": "Numero di episodi",
              "type": "choice",
              "options": [
                {
                  "value": "KNOWN",
                  "label": "Noto"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non ricorda"
                }
              ]
            },
            {
              "key": "episodes",
              "label": "Episodi negli ultimi 7 giorni",
              "type": "number",
              "min": 0,
              "integer": true,
              "inactiveWhen": [
                {
                  "key": "episodesReason",
                  "values": [
                    "UNKNOWN"
                  ]
                },
                {
                  "key": "frequency",
                  "values": [
                    "UNKNOWN"
                  ]
                }
              ]
            }
          ]
        },
        {
          "title": "Caratteristiche del blocco",
          "fields": [
            {
              "key": "reason",
              "label": "Cosa impedisce il movimento?",
              "type": "choice",
              "options": [
                {
                  "value": "STUCK",
                  "label": "Si blocca"
                },
                {
                  "value": "PAIN",
                  "label": "Dolore"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non sa"
                },
                {
                  "value": "OTHER",
                  "label": "Altro"
                }
              ]
            },
            {
              "key": "reasonOther",
              "label": "Altro motivo",
              "type": "text",
              "maxLength": 4000,
              "showWhen": [
                {
                  "key": "reason",
                  "values": [
                    "OTHER"
                  ]
                }
              ]
            },
            {
              "key": "movement",
              "label": "Quale movimento?",
              "type": "choice",
              "options": [
                {
                  "value": "BEND",
                  "label": "Piegare"
                },
                {
                  "value": "STRAIGHTEN",
                  "label": "Raddrizzare"
                },
                {
                  "value": "BOTH",
                  "label": "Entrambi"
                },
                {
                  "value": "OTHER",
                  "label": "Altro"
                }
              ],
              "tone": "situation"
            },
            {
              "key": "movementOther",
              "label": "Altro movimento",
              "type": "text",
              "maxLength": 4000,
              "showWhen": [
                {
                  "key": "movement",
                  "values": [
                    "OTHER"
                  ]
                }
              ]
            },
            {
              "key": "durationState",
              "label": "Durata riferita",
              "type": "choice",
              "options": [
                {
                  "value": "KNOWN",
                  "label": "Nota"
                },
                {
                  "value": "VARIABLE",
                  "label": "Variabile"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non sa"
                }
              ]
            },
            {
              "key": "durationValue",
              "label": "Durata",
              "type": "number",
              "min": 0,
              "inactiveWhen": [
                {
                  "key": "durationState",
                  "values": [
                    "UNKNOWN",
                    "VARIABLE"
                  ]
                }
              ]
            },
            {
              "key": "durationUnit",
              "label": "Unità della durata",
              "type": "choice",
              "options": [
                {
                  "value": "SEC",
                  "label": "sec"
                },
                {
                  "value": "MIN",
                  "label": "min"
                }
              ],
              "inactiveWhen": [
                {
                  "key": "durationState",
                  "values": [
                    "UNKNOWN",
                    "VARIABLE"
                  ]
                }
              ]
            },
            {
              "key": "ongoing",
              "label": "È ancora bloccato adesso?",
              "type": "choice",
              "options": [
                {
                  "value": "YES",
                  "label": "Sì",
                  "icon": "check"
                },
                {
                  "value": "NO",
                  "label": "No",
                  "icon": "close"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non sa / non valutabile",
                  "icon": "help_outline"
                }
              ]
            }
          ]
        },
        {
          "title": "Esordio e andamento",
          "fields": [
            {
              "key": "onsetRecall",
              "label": "Quando è iniziato?",
              "type": "choice",
              "options": [
                {
                  "value": "KNOWN",
                  "label": "Data / periodo"
                },
                {
                  "value": "WITH_PAIN",
                  "label": "Insieme al dolore"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non ricorda"
                }
              ],
              "tone": "onset"
            },
            {
              "key": "onset",
              "label": "Data o periodo riferito",
              "type": "text",
              "maxLength": 4000,
              "inactiveWhen": [
                {
                  "key": "onsetRecall",
                  "values": [
                    "UNKNOWN"
                  ]
                }
              ]
            },
            {
              "key": "trend",
              "label": "Come sta evolvendo?",
              "type": "choice",
              "options": [
                {
                  "value": "IMPROVING",
                  "label": "Migliora"
                },
                {
                  "value": "STABLE",
                  "label": "Stabile"
                },
                {
                  "value": "WORSENING",
                  "label": "Peggiora"
                },
                {
                  "value": "VARIABLE",
                  "label": "Variabile"
                }
              ],
              "tone": "trend"
            }
          ]
        },
        {
          "title": "Circostanze e risoluzione",
          "fields": [
            {
              "key": "circumstances",
              "label": "Circostanze riferite",
              "type": "textarea",
              "maxLength": 4000
            },
            {
              "key": "resolution",
              "label": "Come si risolve",
              "type": "textarea",
              "maxLength": 4000
            }
          ],
          "collapsed": true
        },
        {
          "title": "Fonte, data e note",
          "fields": [
            {
              "key": "source",
              "label": "Fonte della raccolta",
              "type": "choice",
              "options": [
                {
                  "value": "PATIENT",
                  "label": "Paziente",
                  "icon": "person"
                },
                {
                  "value": "CAREGIVER",
                  "label": "Caregiver",
                  "icon": "supervisor_account"
                },
                {
                  "value": "PROFESSIONAL",
                  "label": "Professionista",
                  "icon": "medical_services"
                },
                {
                  "value": "DOCUMENT",
                  "label": "Documento",
                  "icon": "description"
                }
              ]
            },
            {
              "key": "reviewedOn",
              "label": "Data della raccolta",
              "type": "date"
            },
            {
              "key": "notes",
              "label": "Note della raccolta",
              "type": "textarea",
              "maxLength": 4000
            }
          ],
          "collapsed": true
        }
      ]
    },
    "lockingClick": {
      "scope": "PROBLEM",
      "label": "Scatto",
      "icon": "touch_app",
      "groups": [
        {
          "title": "Scatto riferito",
          "fields": [
            {
              "key": "state",
              "label": "Stato della raccolta",
              "type": "choice",
              "options": [
                {
                  "value": "PRESENT",
                  "label": "Presente",
                  "icon": "check"
                },
                {
                  "value": "ABSENT",
                  "label": "Assente, verificato",
                  "icon": "close"
                },
                {
                  "value": "UNCERTAIN",
                  "label": "Da chiarire",
                  "icon": "help_outline"
                },
                {
                  "value": "NOT_COLLECTED",
                  "label": "Non raccolto",
                  "icon": "pending"
                }
              ]
            },
            {
              "key": "activity",
              "label": "Attività di riferimento",
              "type": "text",
              "maxLength": 4000
            },
            {
              "key": "timeframe",
              "label": "Periodo della limitazione",
              "type": "choice",
              "options": [
                {
                  "value": "NOW",
                  "label": "Adesso"
                },
                {
                  "value": "H24",
                  "label": "Ultime 24 ore"
                },
                {
                  "value": "D7",
                  "label": "Ultimi 7 giorni"
                },
                {
                  "value": "OTHER",
                  "label": "Altro periodo"
                }
              ]
            },
            {
              "key": "periodText",
              "label": "Specifica il periodo",
              "type": "text",
              "maxLength": 4000,
              "showWhen": [
                {
                  "key": "timeframe",
                  "values": [
                    "OTHER"
                  ]
                }
              ]
            },
            {
              "key": "intensity",
              "label": "Quanto limita questa attività? · 0–10",
              "type": "scale",
              "min": 0,
              "max": 10,
              "inactiveWhen": [
                {
                  "key": "intensityReason",
                  "values": [
                    "UNKNOWN"
                  ]
                }
              ]
            },
            {
              "key": "intensityReason",
              "label": "Risposta sull’intensità",
              "type": "choice",
              "options": [
                {
                  "value": "UNKNOWN",
                  "label": "Non sa"
                }
              ]
            },
            {
              "key": "episodesReason",
              "label": "Numero di episodi",
              "type": "choice",
              "options": [
                {
                  "value": "KNOWN",
                  "label": "Noto"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non ricorda"
                }
              ]
            },
            {
              "key": "episodes",
              "label": "Episodi negli ultimi 7 giorni",
              "type": "number",
              "min": 0,
              "integer": true,
              "inactiveWhen": [
                {
                  "key": "episodesReason",
                  "values": [
                    "UNKNOWN"
                  ]
                },
                {
                  "key": "frequency",
                  "values": [
                    "UNKNOWN"
                  ]
                }
              ]
            },
            {
              "key": "frequency",
              "label": "Frequenza degli scatti",
              "type": "choice",
              "options": [
                {
                  "value": "OCCASIONAL",
                  "label": "Occasionale"
                },
                {
                  "value": "EVERY",
                  "label": "Ogni volta"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non sa"
                }
              ]
            },
            {
              "key": "countActivity",
              "label": "Attività durante il conteggio",
              "type": "text",
              "maxLength": 4000
            }
          ]
        },
        {
          "title": "Caratteristiche dello scatto",
          "fields": [
            {
              "key": "perception",
              "label": "Come viene percepito?",
              "type": "choice",
              "options": [
                {
                  "value": "AUDIBLE",
                  "label": "Si sente il rumore"
                },
                {
                  "value": "FELT",
                  "label": "Si percepisce"
                },
                {
                  "value": "BOTH",
                  "label": "Entrambi"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non sa"
                }
              ]
            },
            {
              "key": "movements",
              "label": "Durante quale movimento?",
              "type": "multi",
              "options": [
                {
                  "value": "BEND",
                  "label": "Piegare"
                },
                {
                  "value": "STRAIGHTEN",
                  "label": "Raddrizzare"
                },
                {
                  "value": "OTHER",
                  "label": "Altro"
                }
              ],
              "tone": "situation"
            },
            {
              "key": "movementOther",
              "label": "Altro movimento",
              "type": "text",
              "maxLength": 4000,
              "showWhen": [
                {
                  "key": "movements",
                  "values": [
                    "OTHER"
                  ]
                }
              ]
            },
            {
              "key": "associatedPain",
              "label": "Accompagnato da dolore?",
              "type": "choice",
              "options": [
                {
                  "value": "YES",
                  "label": "Sì",
                  "icon": "check"
                },
                {
                  "value": "NO",
                  "label": "No",
                  "icon": "close"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non sa / non valutabile",
                  "icon": "help_outline"
                }
              ]
            },
            {
              "key": "interrupts",
              "label": "Interrompe il movimento?",
              "type": "choice",
              "options": [
                {
                  "value": "YES",
                  "label": "Sì",
                  "icon": "check"
                },
                {
                  "value": "NO",
                  "label": "No",
                  "icon": "close"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non sa / non valutabile",
                  "icon": "help_outline"
                }
              ]
            }
          ]
        },
        {
          "title": "Esordio e andamento",
          "fields": [
            {
              "key": "onsetRecall",
              "label": "Quando è iniziato?",
              "type": "choice",
              "options": [
                {
                  "value": "KNOWN",
                  "label": "Data / periodo"
                },
                {
                  "value": "WITH_PAIN",
                  "label": "Insieme al dolore"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non ricorda"
                }
              ],
              "tone": "onset"
            },
            {
              "key": "onset",
              "label": "Data o periodo riferito",
              "type": "text",
              "maxLength": 4000,
              "inactiveWhen": [
                {
                  "key": "onsetRecall",
                  "values": [
                    "UNKNOWN"
                  ]
                }
              ]
            },
            {
              "key": "trend",
              "label": "Come sta evolvendo?",
              "type": "choice",
              "options": [
                {
                  "value": "IMPROVING",
                  "label": "Migliora"
                },
                {
                  "value": "STABLE",
                  "label": "Stabile"
                },
                {
                  "value": "WORSENING",
                  "label": "Peggiora"
                },
                {
                  "value": "VARIABLE",
                  "label": "Variabile"
                }
              ],
              "tone": "trend"
            }
          ]
        },
        {
          "title": "Ripetibilità e sintomi",
          "fields": [
            {
              "key": "repeatability",
              "label": "In quali condizioni si ripete",
              "type": "textarea",
              "maxLength": 4000
            },
            {
              "key": "associated",
              "label": "Sintomi associati",
              "type": "textarea",
              "maxLength": 4000
            }
          ],
          "collapsed": true
        },
        {
          "title": "Fonte, data e note",
          "fields": [
            {
              "key": "source",
              "label": "Fonte della raccolta",
              "type": "choice",
              "options": [
                {
                  "value": "PATIENT",
                  "label": "Paziente",
                  "icon": "person"
                },
                {
                  "value": "CAREGIVER",
                  "label": "Caregiver",
                  "icon": "supervisor_account"
                },
                {
                  "value": "PROFESSIONAL",
                  "label": "Professionista",
                  "icon": "medical_services"
                },
                {
                  "value": "DOCUMENT",
                  "label": "Documento",
                  "icon": "description"
                }
              ]
            },
            {
              "key": "reviewedOn",
              "label": "Data della raccolta",
              "type": "date"
            },
            {
              "key": "notes",
              "label": "Note della raccolta",
              "type": "textarea",
              "maxLength": 4000
            }
          ],
          "collapsed": true
        }
      ]
    },
    "weakness": {
      "scope": "PROBLEM",
      "label": "Debolezza",
      "icon": "fitness_center",
      "groups": [
        {
          "title": "Misura rapida",
          "fields": [
            {
              "key": "state",
              "label": "Stato della raccolta",
              "type": "choice",
              "options": [
                {
                  "value": "PRESENT",
                  "label": "Presente",
                  "icon": "check"
                },
                {
                  "value": "ABSENT",
                  "label": "Assente, verificato",
                  "icon": "close"
                },
                {
                  "value": "UNCERTAIN",
                  "label": "Da chiarire",
                  "icon": "help_outline"
                },
                {
                  "value": "NOT_COLLECTED",
                  "label": "Non raccolto",
                  "icon": "pending"
                }
              ]
            },
            {
              "key": "intensity",
              "label": "Quanta debolezza percepisce adesso? · 0–10",
              "type": "scale",
              "min": 0,
              "max": 10,
              "inactiveWhen": [
                {
                  "key": "intensityReason",
                  "values": [
                    "UNKNOWN"
                  ]
                }
              ]
            },
            {
              "key": "intensityReason",
              "label": "Risposta sull’intensità",
              "type": "choice",
              "options": [
                {
                  "value": "UNKNOWN",
                  "label": "Non sa"
                }
              ]
            },
            {
              "key": "activity",
              "label": "Attività di riferimento",
              "type": "text",
              "maxLength": 4000
            }
          ],
          "description": "La debolezza percepita rimane distinta dalla forza misurata."
        },
        {
          "title": "Esordio e andamento",
          "fields": [
            {
              "key": "onsetRecall",
              "label": "Quando è iniziato?",
              "type": "choice",
              "options": [
                {
                  "value": "KNOWN",
                  "label": "Data / periodo"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non ricorda"
                }
              ],
              "tone": "onset"
            },
            {
              "key": "onset",
              "label": "Data o periodo riferito",
              "type": "text",
              "maxLength": 4000,
              "inactiveWhen": [
                {
                  "key": "onsetRecall",
                  "values": [
                    "UNKNOWN"
                  ]
                }
              ]
            },
            {
              "key": "trend",
              "label": "Come sta evolvendo?",
              "type": "choice",
              "options": [
                {
                  "value": "IMPROVING",
                  "label": "Migliora"
                },
                {
                  "value": "STABLE",
                  "label": "Stabile"
                },
                {
                  "value": "WORSENING",
                  "label": "Peggiora"
                },
                {
                  "value": "VARIABLE",
                  "label": "Variabile"
                }
              ],
              "tone": "trend"
            }
          ]
        },
        {
          "title": "Comparsa e recupero",
          "fields": [
            {
              "key": "onsetMode",
              "label": "Modalità di esordio",
              "type": "choice",
              "options": [
                {
                  "value": "SUDDEN",
                  "label": "Improvvisa"
                },
                {
                  "value": "GRADUAL",
                  "label": "Graduale"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non ricorda"
                }
              ],
              "tone": "onset"
            },
            {
              "key": "timing",
              "label": "Quando compare?",
              "type": "multi",
              "options": [
                {
                  "value": "IMMEDIATE",
                  "label": "Subito"
                },
                {
                  "value": "REPETITIONS",
                  "label": "Con le ripetizioni"
                },
                {
                  "value": "EFFORT",
                  "label": "Con lo sforzo"
                },
                {
                  "value": "OTHER",
                  "label": "Altro"
                }
              ],
              "tone": "situation"
            },
            {
              "key": "timingOther",
              "label": "Altra situazione",
              "type": "text",
              "maxLength": 4000,
              "showWhen": [
                {
                  "key": "timing",
                  "values": [
                    "OTHER"
                  ]
                }
              ]
            },
            {
              "key": "recoveryResponse",
              "label": "Con il riposo?",
              "type": "choice",
              "options": [
                {
                  "value": "FULL",
                  "label": "Recupera"
                },
                {
                  "value": "PARTIAL",
                  "label": "Recupera in parte"
                },
                {
                  "value": "NONE",
                  "label": "Non cambia"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non sa"
                }
              ],
              "tone": "relief"
            }
          ]
        },
        {
          "title": "Sintomi e attività",
          "fields": [
            {
              "key": "associatedPain",
              "label": "Dolore associato?",
              "type": "choice",
              "options": [
                {
                  "value": "YES",
                  "label": "Sì",
                  "icon": "check"
                },
                {
                  "value": "NO",
                  "label": "No",
                  "icon": "close"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non sa / non valutabile",
                  "icon": "help_outline"
                }
              ]
            },
            {
              "key": "sensitivity",
              "label": "Alterazioni della sensibilità riferite",
              "type": "textarea",
              "maxLength": 4000
            },
            {
              "key": "associated",
              "label": "Altri sintomi associati",
              "type": "textarea",
              "maxLength": 4000
            },
            {
              "key": "impact",
              "label": "Attività limitate",
              "type": "textarea",
              "maxLength": 4000
            }
          ],
          "collapsed": true
        },
        {
          "title": "Fonte, data e note",
          "fields": [
            {
              "key": "source",
              "label": "Fonte della raccolta",
              "type": "choice",
              "options": [
                {
                  "value": "PATIENT",
                  "label": "Paziente",
                  "icon": "person"
                },
                {
                  "value": "CAREGIVER",
                  "label": "Caregiver",
                  "icon": "supervisor_account"
                },
                {
                  "value": "PROFESSIONAL",
                  "label": "Professionista",
                  "icon": "medical_services"
                },
                {
                  "value": "DOCUMENT",
                  "label": "Documento",
                  "icon": "description"
                }
              ]
            },
            {
              "key": "reviewedOn",
              "label": "Data della raccolta",
              "type": "date"
            },
            {
              "key": "notes",
              "label": "Note della raccolta",
              "type": "textarea",
              "maxLength": 4000
            }
          ],
          "collapsed": true
        }
      ]
    },
    "fatigue": {
      "scope": "PROBLEM",
      "label": "Fatica",
      "icon": "battery_alert",
      "groups": [
        {
          "title": "Misura rapida",
          "fields": [
            {
              "key": "state",
              "label": "Stato della raccolta",
              "type": "choice",
              "options": [
                {
                  "value": "PRESENT",
                  "label": "Presente",
                  "icon": "check"
                },
                {
                  "value": "ABSENT",
                  "label": "Assente, verificato",
                  "icon": "close"
                },
                {
                  "value": "UNCERTAIN",
                  "label": "Da chiarire",
                  "icon": "help_outline"
                },
                {
                  "value": "NOT_COLLECTED",
                  "label": "Non raccolto",
                  "icon": "pending"
                }
              ]
            },
            {
              "key": "intensity",
              "label": "Quanta fatica percepisce adesso? · 0–10",
              "type": "scale",
              "min": 0,
              "max": 10,
              "inactiveWhen": [
                {
                  "key": "intensityReason",
                  "values": [
                    "UNKNOWN"
                  ]
                }
              ]
            },
            {
              "key": "intensityReason",
              "label": "Risposta sull’intensità",
              "type": "choice",
              "options": [
                {
                  "value": "UNKNOWN",
                  "label": "Non sa"
                }
              ]
            },
            {
              "key": "activity",
              "label": "Attività di riferimento",
              "type": "text",
              "maxLength": 4000
            }
          ],
          "description": "La fatica può essere localizzata o generale."
        },
        {
          "title": "Esordio e andamento",
          "fields": [
            {
              "key": "onsetRecall",
              "label": "Quando è iniziato?",
              "type": "choice",
              "options": [
                {
                  "value": "KNOWN",
                  "label": "Data / periodo"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non ricorda"
                }
              ],
              "tone": "onset"
            },
            {
              "key": "onset",
              "label": "Data o periodo riferito",
              "type": "text",
              "maxLength": 4000,
              "inactiveWhen": [
                {
                  "key": "onsetRecall",
                  "values": [
                    "UNKNOWN"
                  ]
                }
              ]
            },
            {
              "key": "trend",
              "label": "Come sta evolvendo?",
              "type": "choice",
              "options": [
                {
                  "value": "IMPROVING",
                  "label": "Migliora"
                },
                {
                  "value": "STABLE",
                  "label": "Stabile"
                },
                {
                  "value": "WORSENING",
                  "label": "Peggiora"
                },
                {
                  "value": "VARIABLE",
                  "label": "Variabile"
                }
              ],
              "tone": "trend"
            }
          ]
        },
        {
          "title": "Comparsa e recupero",
          "fields": [
            {
              "key": "onsetMode",
              "label": "Modalità di esordio",
              "type": "choice",
              "options": [
                {
                  "value": "SUDDEN",
                  "label": "Improvvisa"
                },
                {
                  "value": "GRADUAL",
                  "label": "Graduale"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non ricorda"
                }
              ],
              "tone": "onset"
            },
            {
              "key": "timing",
              "label": "Quando compare?",
              "type": "multi",
              "options": [
                {
                  "value": "REST",
                  "label": "A riposo"
                },
                {
                  "value": "DURING",
                  "label": "Durante attività"
                },
                {
                  "value": "AFTER",
                  "label": "Dopo attività"
                },
                {
                  "value": "OTHER",
                  "label": "Altro"
                }
              ],
              "tone": "situation"
            },
            {
              "key": "timingOther",
              "label": "Altra situazione",
              "type": "text",
              "maxLength": 4000,
              "showWhen": [
                {
                  "key": "timing",
                  "values": [
                    "OTHER"
                  ]
                }
              ]
            },
            {
              "key": "recoveryResponse",
              "label": "Con il riposo?",
              "type": "choice",
              "options": [
                {
                  "value": "FULL",
                  "label": "Recupera"
                },
                {
                  "value": "PARTIAL",
                  "label": "Recupera in parte"
                },
                {
                  "value": "NONE",
                  "label": "Non recupera"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non sa"
                }
              ],
              "tone": "relief"
            },
            {
              "key": "recoveryState",
              "label": "Durata riferita",
              "type": "choice",
              "options": [
                {
                  "value": "KNOWN",
                  "label": "Nota"
                },
                {
                  "value": "VARIABLE",
                  "label": "Variabile"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non sa"
                }
              ]
            },
            {
              "key": "recoveryValue",
              "label": "Durata",
              "type": "number",
              "min": 0,
              "inactiveWhen": [
                {
                  "key": "recoveryState",
                  "values": [
                    "UNKNOWN",
                    "VARIABLE"
                  ]
                }
              ]
            },
            {
              "key": "recoveryUnit",
              "label": "Unità della durata",
              "type": "choice",
              "options": [
                {
                  "value": "MIN",
                  "label": "min"
                },
                {
                  "value": "H",
                  "label": "ore"
                }
              ],
              "inactiveWhen": [
                {
                  "key": "recoveryState",
                  "values": [
                    "UNKNOWN",
                    "VARIABLE"
                  ]
                }
              ]
            }
          ]
        },
        {
          "title": "Sintomi e attività",
          "fields": [
            {
              "key": "sleep",
              "label": "Sonno e riposo notturno",
              "type": "textarea",
              "maxLength": 4000
            },
            {
              "key": "associated",
              "label": "Altri sintomi associati",
              "type": "textarea",
              "maxLength": 4000
            },
            {
              "key": "impact",
              "label": "Attività limitate",
              "type": "textarea",
              "maxLength": 4000
            }
          ],
          "collapsed": true
        },
        {
          "title": "Fonte, data e note",
          "fields": [
            {
              "key": "source",
              "label": "Fonte della raccolta",
              "type": "choice",
              "options": [
                {
                  "value": "PATIENT",
                  "label": "Paziente",
                  "icon": "person"
                },
                {
                  "value": "CAREGIVER",
                  "label": "Caregiver",
                  "icon": "supervisor_account"
                },
                {
                  "value": "PROFESSIONAL",
                  "label": "Professionista",
                  "icon": "medical_services"
                },
                {
                  "value": "DOCUMENT",
                  "label": "Documento",
                  "icon": "description"
                }
              ]
            },
            {
              "key": "reviewedOn",
              "label": "Data della raccolta",
              "type": "date"
            },
            {
              "key": "notes",
              "label": "Note della raccolta",
              "type": "textarea",
              "maxLength": 4000
            }
          ],
          "collapsed": true
        }
      ]
    },
    "scar": {
      "scope": "PROBLEM",
      "label": "Cicatrice",
      "icon": "healing",
      "groups": [
        {
          "title": "Caratteristiche del reperto",
          "fields": [
            {
              "key": "state",
              "label": "Stato della raccolta",
              "type": "choice",
              "options": [
                {
                  "value": "PRESENT",
                  "label": "Presente",
                  "icon": "check"
                },
                {
                  "value": "ABSENT",
                  "label": "Assente, verificato",
                  "icon": "close"
                },
                {
                  "value": "UNCERTAIN",
                  "label": "Da chiarire",
                  "icon": "help_outline"
                },
                {
                  "value": "NOT_COLLECTED",
                  "label": "Non raccolto",
                  "icon": "pending"
                }
              ]
            },
            {
              "key": "surface",
              "label": "Superficie",
              "type": "choice",
              "options": [
                {
                  "value": "CLOSED",
                  "label": "Chiusa"
                },
                {
                  "value": "INCOMPLETE",
                  "label": "Non completamente chiusa"
                },
                {
                  "value": "NOT_EVALUATED",
                  "label": "Da valutare"
                }
              ]
            },
            {
              "key": "color",
              "label": "Colore rispetto alla cute vicina",
              "type": "choice",
              "options": [
                {
                  "value": "SIMILAR",
                  "label": "Simile"
                },
                {
                  "value": "REDDER",
                  "label": "Più rosso"
                },
                {
                  "value": "DARKER",
                  "label": "Più scuro"
                },
                {
                  "value": "LIGHTER",
                  "label": "Più chiaro"
                }
              ]
            },
            {
              "key": "profile",
              "label": "Profilo",
              "type": "choice",
              "options": [
                {
                  "value": "FLAT",
                  "label": "Piano"
                },
                {
                  "value": "RAISED",
                  "label": "Rilevato"
                },
                {
                  "value": "DEPRESSED",
                  "label": "Depresso"
                }
              ]
            }
          ]
        },
        {
          "title": "Origine ed evoluzione",
          "fields": [
            {
              "key": "description",
              "label": "Descrizione della cicatrice",
              "type": "textarea",
              "maxLength": 4000
            },
            {
              "key": "origin",
              "label": "Origine riferita",
              "type": "text",
              "maxLength": 4000
            },
            {
              "key": "originRecall",
              "label": "Quando si è formata?",
              "type": "choice",
              "options": [
                {
                  "value": "KNOWN",
                  "label": "Data / periodo"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non ricorda"
                }
              ],
              "tone": "onset"
            },
            {
              "key": "originPeriod",
              "label": "Data o periodo di origine",
              "type": "text",
              "maxLength": 4000,
              "inactiveWhen": [
                {
                  "key": "originRecall",
                  "values": [
                    "UNKNOWN"
                  ]
                }
              ]
            },
            {
              "key": "evolution",
              "label": "Evoluzione e cambiamenti riferiti",
              "type": "textarea",
              "maxLength": 4000
            }
          ]
        },
        {
          "title": "Relazioni esplicite",
          "fields": [
            {
              "key": "legacyObservationRelation",
              "label": "Relazione con un’osservazione precedente",
              "type": "choice",
              "options": [
                {
                  "value": "SAME",
                  "label": "Stesso reperto"
                },
                {
                  "value": "DIFFERENT",
                  "label": "Altro reperto"
                },
                {
                  "value": "UNCERTAIN",
                  "label": "Da chiarire"
                }
              ]
            },
            {
              "key": "painLink",
              "label": "Associazione con il dolore",
              "type": "choice",
              "options": [
                {
                  "value": "LINKED",
                  "label": "Collegato"
                },
                {
                  "value": "NOT_LINKED",
                  "label": "Non collegato"
                },
                {
                  "value": "UNCERTAIN",
                  "label": "Da chiarire"
                }
              ]
            },
            {
              "key": "swellingLink",
              "label": "Associazione con il gonfiore",
              "type": "choice",
              "options": [
                {
                  "value": "LINKED",
                  "label": "Collegato"
                },
                {
                  "value": "NOT_LINKED",
                  "label": "Non collegato"
                },
                {
                  "value": "UNCERTAIN",
                  "label": "Da chiarire"
                }
              ]
            }
          ],
          "collapsed": true,
          "description": "Le associazioni non creano sintomi o misure e non uniscono le raccolte precedenti."
        },
        {
          "title": "Fonte, data e note",
          "fields": [
            {
              "key": "source",
              "label": "Fonte della raccolta",
              "type": "choice",
              "options": [
                {
                  "value": "PATIENT",
                  "label": "Paziente",
                  "icon": "person"
                },
                {
                  "value": "CAREGIVER",
                  "label": "Caregiver",
                  "icon": "supervisor_account"
                },
                {
                  "value": "PROFESSIONAL",
                  "label": "Professionista",
                  "icon": "medical_services"
                },
                {
                  "value": "DOCUMENT",
                  "label": "Documento",
                  "icon": "description"
                }
              ]
            },
            {
              "key": "reviewedOn",
              "label": "Data della raccolta",
              "type": "date"
            },
            {
              "key": "notes",
              "label": "Note della raccolta",
              "type": "textarea",
              "maxLength": 4000
            }
          ],
          "collapsed": true
        }
      ]
    },
    "scarDimensions": {
      "scope": "PROBLEM",
      "label": "Dimensioni della cicatrice",
      "icon": "straighten",
      "groups": [
        {
          "title": "Dimensioni",
          "fields": [
            {
              "key": "length",
              "label": "Lunghezza",
              "type": "number",
              "min": 0
            },
            {
              "key": "width",
              "label": "Larghezza",
              "type": "number",
              "min": 0
            },
            {
              "key": "unit",
              "label": "Unità",
              "type": "choice",
              "options": [
                {
                  "value": "MM",
                  "label": "mm"
                },
                {
                  "value": "CM",
                  "label": "cm"
                }
              ]
            },
            {
              "key": "method",
              "label": "Metodo / strumento",
              "type": "text",
              "maxLength": 4000
            }
          ],
          "description": "Cambiare l’unità mantiene i numeri inseriti."
        },
        {
          "title": "Fonte, data e note",
          "fields": [
            {
              "key": "source",
              "label": "Fonte della raccolta",
              "type": "choice",
              "options": [
                {
                  "value": "PATIENT",
                  "label": "Paziente",
                  "icon": "person"
                },
                {
                  "value": "CAREGIVER",
                  "label": "Caregiver",
                  "icon": "supervisor_account"
                },
                {
                  "value": "PROFESSIONAL",
                  "label": "Professionista",
                  "icon": "medical_services"
                },
                {
                  "value": "DOCUMENT",
                  "label": "Documento",
                  "icon": "description"
                }
              ]
            },
            {
              "key": "reviewedOn",
              "label": "Data della raccolta",
              "type": "date"
            },
            {
              "key": "notes",
              "label": "Note della raccolta",
              "type": "textarea",
              "maxLength": 4000
            }
          ],
          "collapsed": true
        }
      ]
    },
    "scarPalpation": {
      "scope": "PROBLEM",
      "label": "Palpazione della cicatrice",
      "icon": "front_hand",
      "groups": [
        {
          "title": "Palpazione",
          "fields": [
            {
              "key": "mobility",
              "label": "Mobilità dei tessuti",
              "type": "choice",
              "options": [
                {
                  "value": "MOBILE",
                  "label": "Mobile"
                },
                {
                  "value": "REDUCED",
                  "label": "Mobilità ridotta"
                },
                {
                  "value": "NOT_EVALUATED",
                  "label": "Non valutata"
                }
              ]
            },
            {
              "key": "response",
              "label": "Risposta riferita",
              "type": "choice",
              "options": [
                {
                  "value": "NONE",
                  "label": "Nessuna risposta riferita"
                },
                {
                  "value": "PAIN",
                  "label": "Dolore"
                },
                {
                  "value": "OTHER",
                  "label": "Altra sensazione"
                },
                {
                  "value": "NOT_EVALUATED",
                  "label": "Non valutata"
                }
              ]
            },
            {
              "key": "responseOther",
              "label": "Altra sensazione",
              "type": "text",
              "maxLength": 4000,
              "showWhen": [
                {
                  "key": "response",
                  "values": [
                    "OTHER"
                  ]
                }
              ]
            },
            {
              "key": "sensitivity",
              "label": "Sensibilità e distribuzione riferite",
              "type": "textarea",
              "maxLength": 4000
            }
          ]
        },
        {
          "title": "Fonte, data e note",
          "fields": [
            {
              "key": "source",
              "label": "Fonte della raccolta",
              "type": "choice",
              "options": [
                {
                  "value": "PATIENT",
                  "label": "Paziente",
                  "icon": "person"
                },
                {
                  "value": "CAREGIVER",
                  "label": "Caregiver",
                  "icon": "supervisor_account"
                },
                {
                  "value": "PROFESSIONAL",
                  "label": "Professionista",
                  "icon": "medical_services"
                },
                {
                  "value": "DOCUMENT",
                  "label": "Documento",
                  "icon": "description"
                }
              ]
            },
            {
              "key": "reviewedOn",
              "label": "Data della raccolta",
              "type": "date"
            },
            {
              "key": "notes",
              "label": "Note della raccolta",
              "type": "textarea",
              "maxLength": 4000
            }
          ],
          "collapsed": true
        }
      ]
    },
    "historyEpisodes": {
      "scope": "PROBLEM",
      "label": "Episodi simili e trattamenti precedenti",
      "icon": "history",
      "groups": [
        {
          "title": "Storia di questo problema",
          "fields": [
            {
              "key": "records",
              "label": "Episodi locali",
              "type": "records",
              "maxItems": 200,
              "fields": [
                {
                  "key": "title",
                  "label": "Titolo / informazione",
                  "type": "text",
                  "maxLength": 240,
                  "required": true
                },
                {
                  "key": "periodRecall",
                  "label": "Periodo riferito",
                  "type": "choice",
                  "options": [
                    {
                      "value": "KNOWN",
                      "label": "Noto"
                    },
                    {
                      "value": "UNKNOWN",
                      "label": "Non ricorda"
                    }
                  ]
                },
                {
                  "key": "period",
                  "label": "Data o periodo",
                  "type": "text",
                  "maxLength": 4000,
                  "inactiveWhen": [
                    {
                      "key": "periodRecall",
                      "values": [
                        "UNKNOWN"
                      ]
                    }
                  ]
                },
                {
                  "key": "source",
                  "label": "Fonte di questa voce",
                  "type": "choice",
                  "options": [
                    {
                      "value": "PATIENT",
                      "label": "Paziente",
                      "icon": "person"
                    },
                    {
                      "value": "CAREGIVER",
                      "label": "Caregiver",
                      "icon": "supervisor_account"
                    },
                    {
                      "value": "PROFESSIONAL",
                      "label": "Professionista",
                      "icon": "medical_services"
                    },
                    {
                      "value": "DOCUMENT",
                      "label": "Documento",
                      "icon": "description"
                    }
                  ]
                },
                {
                  "key": "reviewedOn",
                  "label": "Data della raccolta della voce",
                  "type": "date"
                },
                {
                  "key": "description",
                  "label": "Descrizione",
                  "type": "textarea",
                  "maxLength": 4000
                },
                {
                  "key": "notes",
                  "label": "Note",
                  "type": "textarea",
                  "maxLength": 4000
                }
              ]
            }
          ],
          "description": "Queste voci appartengono al problema attivo; l’anamnesi generale rimane nella storia della persona."
        }
      ]
    },
    "observationSkin": {
      "scope": "FINDING",
      "label": "Cute",
      "icon": "visibility",
      "groups": [
        {
          "title": "Osservazione",
          "fields": [
            {
              "key": "state",
              "label": "Stato della raccolta",
              "type": "choice",
              "options": [
                {
                  "value": "PRESENT",
                  "label": "Presente",
                  "icon": "check"
                },
                {
                  "value": "ABSENT",
                  "label": "Assente, verificato",
                  "icon": "close"
                },
                {
                  "value": "UNCERTAIN",
                  "label": "Da chiarire",
                  "icon": "help_outline"
                },
                {
                  "value": "NOT_COLLECTED",
                  "label": "Non raccolto",
                  "icon": "pending"
                }
              ]
            },
            {
              "key": "location",
              "label": "Sede precisa",
              "type": "text",
              "maxLength": 4000
            },
            {
              "key": "distribution",
              "label": "Distribuzione",
              "type": "choice",
              "options": [
                {
                  "value": "LOCALIZED",
                  "label": "Localizzata"
                },
                {
                  "value": "DIFFUSE",
                  "label": "Diffusa"
                },
                {
                  "value": "OTHER",
                  "label": "Altra distribuzione"
                }
              ]
            },
            {
              "key": "comparison",
              "label": "Confronto tra i lati",
              "type": "text",
              "maxLength": 4000
            },
            {
              "key": "color",
              "label": "Colore",
              "type": "choice",
              "options": [
                {
                  "value": "SIMILAR",
                  "label": "Simile"
                },
                {
                  "value": "REDDER",
                  "label": "Più arrossato"
                },
                {
                  "value": "LIGHTER",
                  "label": "Più chiaro"
                },
                {
                  "value": "DARKER",
                  "label": "Più scuro"
                },
                {
                  "value": "OTHER",
                  "label": "Altro"
                }
              ]
            },
            {
              "key": "surface",
              "label": "Superficie / integrità",
              "type": "text",
              "maxLength": 4000
            },
            {
              "key": "description",
              "label": "Descrizione del rilievo",
              "type": "textarea",
              "maxLength": 4000
            }
          ]
        },
        {
          "title": "Fonte, data e note",
          "fields": [
            {
              "key": "source",
              "label": "Fonte della raccolta",
              "type": "choice",
              "options": [
                {
                  "value": "PATIENT",
                  "label": "Paziente",
                  "icon": "person"
                },
                {
                  "value": "CAREGIVER",
                  "label": "Caregiver",
                  "icon": "supervisor_account"
                },
                {
                  "value": "PROFESSIONAL",
                  "label": "Professionista",
                  "icon": "medical_services"
                },
                {
                  "value": "DOCUMENT",
                  "label": "Documento",
                  "icon": "description"
                }
              ]
            },
            {
              "key": "reviewedOn",
              "label": "Data della raccolta",
              "type": "date"
            },
            {
              "key": "notes",
              "label": "Note della raccolta",
              "type": "textarea",
              "maxLength": 4000
            }
          ],
          "collapsed": true
        }
      ]
    },
    "observationPosture": {
      "scope": "FINDING",
      "label": "Postura e appoggio",
      "icon": "visibility",
      "groups": [
        {
          "title": "Osservazione",
          "fields": [
            {
              "key": "state",
              "label": "Stato della raccolta",
              "type": "choice",
              "options": [
                {
                  "value": "PRESENT",
                  "label": "Presente",
                  "icon": "check"
                },
                {
                  "value": "ABSENT",
                  "label": "Assente, verificato",
                  "icon": "close"
                },
                {
                  "value": "UNCERTAIN",
                  "label": "Da chiarire",
                  "icon": "help_outline"
                },
                {
                  "value": "NOT_COLLECTED",
                  "label": "Non raccolto",
                  "icon": "pending"
                }
              ]
            },
            {
              "key": "location",
              "label": "Sede precisa",
              "type": "text",
              "maxLength": 4000
            },
            {
              "key": "distribution",
              "label": "Distribuzione",
              "type": "choice",
              "options": [
                {
                  "value": "LOCALIZED",
                  "label": "Localizzata"
                },
                {
                  "value": "DIFFUSE",
                  "label": "Diffusa"
                },
                {
                  "value": "OTHER",
                  "label": "Altra distribuzione"
                }
              ]
            },
            {
              "key": "comparison",
              "label": "Confronto tra i lati",
              "type": "text",
              "maxLength": 4000
            },
            {
              "key": "support",
              "label": "Distribuzione dell’appoggio",
              "type": "choice",
              "options": [
                {
                  "value": "SYMMETRIC",
                  "label": "Simmetrica"
                },
                {
                  "value": "ASYMMETRIC",
                  "label": "Asimmetrica"
                },
                {
                  "value": "NOT_EVALUATED",
                  "label": "Non valutata"
                }
              ]
            },
            {
              "key": "condition",
              "label": "Posizione e condizione osservata",
              "type": "text",
              "maxLength": 4000
            },
            {
              "key": "description",
              "label": "Descrizione del rilievo",
              "type": "textarea",
              "maxLength": 4000
            }
          ]
        },
        {
          "title": "Fonte, data e note",
          "fields": [
            {
              "key": "source",
              "label": "Fonte della raccolta",
              "type": "choice",
              "options": [
                {
                  "value": "PATIENT",
                  "label": "Paziente",
                  "icon": "person"
                },
                {
                  "value": "CAREGIVER",
                  "label": "Caregiver",
                  "icon": "supervisor_account"
                },
                {
                  "value": "PROFESSIONAL",
                  "label": "Professionista",
                  "icon": "medical_services"
                },
                {
                  "value": "DOCUMENT",
                  "label": "Documento",
                  "icon": "description"
                }
              ]
            },
            {
              "key": "reviewedOn",
              "label": "Data della raccolta",
              "type": "date"
            },
            {
              "key": "notes",
              "label": "Note della raccolta",
              "type": "textarea",
              "maxLength": 4000
            }
          ],
          "collapsed": true
        }
      ]
    },
    "palpation": {
      "scope": "FINDING",
      "label": "Palpazione",
      "icon": "front_hand",
      "groups": [
        {
          "title": "Punto esaminato",
          "fields": [
            {
              "key": "structure",
              "label": "Struttura / punto esaminato",
              "type": "text",
              "maxLength": 4000
            },
            {
              "key": "location",
              "label": "Sede precisa / riferimento anatomico",
              "type": "text",
              "maxLength": 4000
            },
            {
              "key": "annotationId",
              "label": "ID del segno collegato",
              "type": "text",
              "maxLength": 100
            },
            {
              "key": "type",
              "label": "Tipo di rilievo",
              "type": "choice",
              "options": [
                {
                  "value": "TENDERNESS",
                  "label": "Dolorabilità"
                },
                {
                  "value": "TEMPERATURE",
                  "label": "Temperatura"
                },
                {
                  "value": "CONSISTENCY",
                  "label": "Consistenza"
                },
                {
                  "value": "MOBILITY",
                  "label": "Mobilità dei tessuti"
                },
                {
                  "value": "OTHER",
                  "label": "Altro"
                }
              ]
            },
            {
              "key": "response",
              "label": "Risposta evocata",
              "type": "choice",
              "options": [
                {
                  "value": "NONE",
                  "label": "Non dolorosa"
                },
                {
                  "value": "PAIN",
                  "label": "Dolorosa"
                },
                {
                  "value": "OTHER",
                  "label": "Altra sensazione"
                },
                {
                  "value": "UNCERTAIN",
                  "label": "Non valutabile"
                }
              ]
            },
            {
              "key": "usualSymptom",
              "label": "Riproduce il sintomo abituale?",
              "type": "choice",
              "options": [
                {
                  "value": "YES",
                  "label": "Sì",
                  "icon": "check"
                },
                {
                  "value": "NO",
                  "label": "No",
                  "icon": "close"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non sa / non valutabile",
                  "icon": "help_outline"
                }
              ]
            },
            {
              "key": "pain",
              "label": "Dolore riferito · 0–10",
              "type": "scale",
              "min": 0,
              "max": 10
            },
            {
              "key": "finding",
              "label": "Rilievo palpatorio",
              "type": "textarea",
              "maxLength": 4000
            },
            {
              "key": "conditions",
              "label": "Posizione, pressione e condizioni",
              "type": "text",
              "maxLength": 4000
            }
          ]
        },
        {
          "title": "Fonte, data e note",
          "fields": [
            {
              "key": "source",
              "label": "Fonte della raccolta",
              "type": "choice",
              "options": [
                {
                  "value": "PATIENT",
                  "label": "Paziente",
                  "icon": "person"
                },
                {
                  "value": "CAREGIVER",
                  "label": "Caregiver",
                  "icon": "supervisor_account"
                },
                {
                  "value": "PROFESSIONAL",
                  "label": "Professionista",
                  "icon": "medical_services"
                },
                {
                  "value": "DOCUMENT",
                  "label": "Documento",
                  "icon": "description"
                }
              ]
            },
            {
              "key": "reviewedOn",
              "label": "Data della raccolta",
              "type": "date"
            },
            {
              "key": "notes",
              "label": "Note della raccolta",
              "type": "textarea",
              "maxLength": 4000
            }
          ],
          "collapsed": true
        }
      ]
    },
    "rom": {
      "scope": "FINDING",
      "label": "Mobilità articolare · ROM",
      "icon": "straighten",
      "groups": [
        {
          "title": "Movimento e modalità",
          "fields": [
            {
              "key": "movement",
              "label": "Movimento esaminato",
              "type": "text",
              "maxLength": 4000
            },
            {
              "key": "mode",
              "label": "Modalità",
              "type": "choice",
              "options": [
                {
                  "value": "ACTIVE",
                  "label": "Attivo"
                },
                {
                  "value": "PASSIVE",
                  "label": "Passivo"
                }
              ]
            }
          ]
        },
        {
          "title": "Prove bilaterali",
          "fields": [
            {
              "key": "trials",
              "label": "Prove ROM",
              "type": "records",
              "maxItems": 200,
              "fields": [
                {
                  "key": "side",
                  "label": "Lato",
                  "type": "choice",
                  "options": [
                    {
                      "value": "RIGHT",
                      "label": "Destro"
                    },
                    {
                      "value": "LEFT",
                      "label": "Sinistro"
                    }
                  ]
                },
                {
                  "key": "value",
                  "label": "Ampiezza",
                  "type": "number",
                  "min": -360,
                  "max": 360,
                  "unit": "°",
                  "adjust": 1
                },
                {
                  "key": "pain",
                  "label": "Dolore durante la prova · 0–10",
                  "type": "scale",
                  "min": 0,
                  "max": 10
                },
                {
                  "key": "quality",
                  "label": "Qualità della prova",
                  "type": "choice",
                  "options": [
                    {
                      "value": "VALID",
                      "label": "Valida",
                      "icon": "check_circle"
                    },
                    {
                      "value": "COMPENSATED",
                      "label": "Con compensi",
                      "icon": "compare_arrows"
                    },
                    {
                      "value": "INTERRUPTED",
                      "label": "Interrotta",
                      "icon": "pause_circle"
                    },
                    {
                      "value": "NOT_EVALUATED",
                      "label": "Da verificare",
                      "icon": "help_outline"
                    }
                  ]
                },
                {
                  "key": "position",
                  "label": "Posizione del paziente",
                  "type": "choice",
                  "options": [
                    {
                      "value": "SUPINE",
                      "label": "Supino"
                    },
                    {
                      "value": "PRONE",
                      "label": "Prono"
                    },
                    {
                      "value": "SITTING",
                      "label": "Seduto"
                    },
                    {
                      "value": "STANDING",
                      "label": "In piedi"
                    },
                    {
                      "value": "SIDE",
                      "label": "Decubito laterale"
                    },
                    {
                      "value": "OTHER",
                      "label": "Altra posizione"
                    }
                  ]
                },
                {
                  "key": "stabilization",
                  "label": "Stabilizzazione",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "source",
                  "label": "Origine del dato",
                  "type": "choice",
                  "options": [
                    {
                      "value": "MANUAL",
                      "label": "Inserimento manuale"
                    },
                    {
                      "value": "IMPORT",
                      "label": "Importazione confermata"
                    },
                    {
                      "value": "DOCUMENT",
                      "label": "Da documento"
                    }
                  ]
                },
                {
                  "key": "reviewedOn",
                  "label": "Data della prova",
                  "type": "date"
                },
                {
                  "key": "sourceName",
                  "label": "Documento / fonte originale",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "method",
                  "label": "Metodo / strumento",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "protocol",
                  "label": "Protocollo e condizioni",
                  "type": "textarea",
                  "maxLength": 4000
                },
                {
                  "key": "notes",
                  "label": "Note della prova",
                  "type": "textarea",
                  "maxLength": 4000
                },
                {
                  "key": "painMoment",
                  "label": "Quando compare il dolore?",
                  "type": "choice",
                  "options": [
                    {
                      "value": "START",
                      "label": "All’inizio"
                    },
                    {
                      "value": "DURING",
                      "label": "Durante"
                    },
                    {
                      "value": "END",
                      "label": "A fine corsa"
                    },
                    {
                      "value": "NOT_EVALUATED",
                      "label": "Non valutato"
                    }
                  ]
                },
                {
                  "key": "painAngle",
                  "label": "Angolo di comparsa",
                  "type": "number",
                  "min": -360,
                  "max": 360,
                  "unit": "°"
                },
                {
                  "key": "compensation",
                  "label": "Compensi",
                  "type": "choice",
                  "options": [
                    {
                      "value": "PRESENT",
                      "label": "Presenti"
                    },
                    {
                      "value": "ABSENT",
                      "label": "Assenti, verificati"
                    },
                    {
                      "value": "NOT_EVALUATED",
                      "label": "Non valutati"
                    }
                  ]
                },
                {
                  "key": "compensationNote",
                  "label": "Descrizione dei compensi",
                  "type": "textarea",
                  "maxLength": 4000
                }
              ],
              "recordLabel": "Prova"
            }
          ]
        }
      ],
      "description": "Ogni prova conserva lato, valore, dolore, qualità e condizioni propri. Il valore vuoto non equivale a zero."
    },
    "strength": {
      "scope": "FINDING",
      "label": "Valutazione della forza",
      "icon": "fitness_center",
      "groups": [
        {
          "title": "Gruppo e metodo",
          "fields": [
            {
              "key": "muscleGroup",
              "label": "Gruppo muscolare",
              "type": "text",
              "maxLength": 4000
            },
            {
              "key": "measurementMethod",
              "label": "Metodo e unità",
              "type": "choice",
              "options": [
                {
                  "value": "DYNAMOMETER_N",
                  "label": "Dinamometria · N"
                },
                {
                  "value": "DYNAMOMETER_KGF",
                  "label": "Dinamometria · kgf"
                },
                {
                  "value": "MANUAL",
                  "label": "Valutazione manuale · 0–5"
                }
              ]
            },
            {
              "key": "referenceSide",
              "label": "Lato di riferimento per il confronto",
              "type": "choice",
              "options": [
                {
                  "value": "RIGHT",
                  "label": "Destro"
                },
                {
                  "value": "LEFT",
                  "label": "Sinistro"
                }
              ]
            }
          ]
        },
        {
          "title": "Prove bilaterali",
          "fields": [
            {
              "key": "trials",
              "label": "Prove di forza",
              "type": "records",
              "maxItems": 200,
              "fields": [
                {
                  "key": "side",
                  "label": "Lato",
                  "type": "choice",
                  "options": [
                    {
                      "value": "RIGHT",
                      "label": "Destro"
                    },
                    {
                      "value": "LEFT",
                      "label": "Sinistro"
                    }
                  ]
                },
                {
                  "key": "value",
                  "label": "Risultato",
                  "type": "number",
                  "min": 0
                },
                {
                  "key": "pain",
                  "label": "Dolore durante la prova · 0–10",
                  "type": "scale",
                  "min": 0,
                  "max": 10
                },
                {
                  "key": "quality",
                  "label": "Qualità della prova",
                  "type": "choice",
                  "options": [
                    {
                      "value": "VALID",
                      "label": "Valida",
                      "icon": "check_circle"
                    },
                    {
                      "value": "COMPENSATED",
                      "label": "Con compensi",
                      "icon": "compare_arrows"
                    },
                    {
                      "value": "INTERRUPTED",
                      "label": "Interrotta",
                      "icon": "pause_circle"
                    },
                    {
                      "value": "NOT_EVALUATED",
                      "label": "Da verificare",
                      "icon": "help_outline"
                    }
                  ]
                },
                {
                  "key": "position",
                  "label": "Posizione del paziente",
                  "type": "choice",
                  "options": [
                    {
                      "value": "SUPINE",
                      "label": "Supino"
                    },
                    {
                      "value": "PRONE",
                      "label": "Prono"
                    },
                    {
                      "value": "SITTING",
                      "label": "Seduto"
                    },
                    {
                      "value": "STANDING",
                      "label": "In piedi"
                    },
                    {
                      "value": "SIDE",
                      "label": "Decubito laterale"
                    },
                    {
                      "value": "OTHER",
                      "label": "Altra posizione"
                    }
                  ]
                },
                {
                  "key": "stabilization",
                  "label": "Stabilizzazione",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "source",
                  "label": "Origine del dato",
                  "type": "choice",
                  "options": [
                    {
                      "value": "MANUAL",
                      "label": "Inserimento manuale"
                    },
                    {
                      "value": "IMPORT",
                      "label": "Importazione confermata"
                    },
                    {
                      "value": "DOCUMENT",
                      "label": "Da documento"
                    }
                  ]
                },
                {
                  "key": "reviewedOn",
                  "label": "Data della prova",
                  "type": "date"
                },
                {
                  "key": "sourceName",
                  "label": "Documento / fonte originale",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "method",
                  "label": "Metodo / strumento",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "protocol",
                  "label": "Protocollo e condizioni",
                  "type": "textarea",
                  "maxLength": 4000
                },
                {
                  "key": "notes",
                  "label": "Note della prova",
                  "type": "textarea",
                  "maxLength": 4000
                },
                {
                  "key": "contraction",
                  "label": "Tipo di contrazione",
                  "type": "choice",
                  "options": [
                    {
                      "value": "ISOMETRIC",
                      "label": "Isometrica"
                    },
                    {
                      "value": "CONCENTRIC",
                      "label": "Concentrica"
                    },
                    {
                      "value": "ECCENTRIC",
                      "label": "Eccentrica"
                    },
                    {
                      "value": "OTHER",
                      "label": "Altra modalità"
                    }
                  ]
                },
                {
                  "key": "acquisitionDuration",
                  "label": "Durata di acquisizione",
                  "type": "number",
                  "min": 0,
                  "unit": "s"
                }
              ],
              "recordLabel": "Prova"
            }
          ]
        }
      ],
      "description": "La forza misurata rimane distinta dalla debolezza percepita. Nessun confronto percentuale della scala manuale."
    },
    "balance": {
      "scope": "FINDING",
      "label": "Appoggio monopodalico",
      "icon": "balance",
      "groups": [
        {
          "title": "Prove e condizioni",
          "fields": [
            {
              "key": "trials",
              "label": "Prove registrate",
              "type": "records",
              "maxItems": 200,
              "fields": [
                {
                  "key": "side",
                  "label": "Lato in appoggio",
                  "type": "choice",
                  "options": [
                    {
                      "value": "RIGHT",
                      "label": "Destro"
                    },
                    {
                      "value": "LEFT",
                      "label": "Sinistro"
                    }
                  ]
                },
                {
                  "key": "eyes",
                  "label": "Occhi",
                  "type": "choice",
                  "options": [
                    {
                      "value": "OPEN",
                      "label": "Aperti"
                    },
                    {
                      "value": "CLOSED",
                      "label": "Chiusi"
                    }
                  ]
                },
                {
                  "key": "surface",
                  "label": "Superficie",
                  "type": "choice",
                  "options": [
                    {
                      "value": "STABLE",
                      "label": "Stabile"
                    },
                    {
                      "value": "UNSTABLE",
                      "label": "Instabile"
                    },
                    {
                      "value": "OTHER",
                      "label": "Altra superficie"
                    }
                  ]
                },
                {
                  "key": "duration",
                  "label": "Tempo registrato",
                  "type": "number",
                  "min": 0,
                  "unit": "s",
                  "stopwatch": true
                },
                {
                  "key": "footContacts",
                  "label": "Contatti del piede sollevato",
                  "type": "number",
                  "min": 0,
                  "integer": true
                },
                {
                  "key": "support",
                  "label": "Sostegno esterno",
                  "type": "choice",
                  "options": [
                    {
                      "value": "NONE",
                      "label": "Senza appoggio"
                    },
                    {
                      "value": "EXTERNAL",
                      "label": "Con sostegno esterno"
                    }
                  ]
                },
                {
                  "key": "assistance",
                  "label": "Aiuto di una persona",
                  "type": "choice",
                  "options": [
                    {
                      "value": "NONE",
                      "label": "Senza assistenza"
                    },
                    {
                      "value": "SUPERVISION",
                      "label": "Supervisione"
                    },
                    {
                      "value": "PHYSICAL",
                      "label": "Assistenza fisica"
                    }
                  ]
                },
                {
                  "key": "beforeHeartRate",
                  "label": "Prima · frequenza cardiaca",
                  "type": "number",
                  "min": 0,
                  "unit": "bpm"
                },
                {
                  "key": "beforeSaturation",
                  "label": "Prima · SpO₂",
                  "type": "number",
                  "min": 0,
                  "max": 100,
                  "unit": "%"
                },
                {
                  "key": "beforeEffortScale",
                  "label": "Prima · scala dello sforzo",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "beforeEffort",
                  "label": "Prima · sforzo percepito",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "beforeSymptoms",
                  "label": "Prima · sintomi riferiti",
                  "type": "textarea",
                  "maxLength": 4000
                },
                {
                  "key": "duringHeartRate",
                  "label": "Durante · frequenza cardiaca",
                  "type": "number",
                  "min": 0,
                  "unit": "bpm"
                },
                {
                  "key": "duringSaturation",
                  "label": "Durante · SpO₂",
                  "type": "number",
                  "min": 0,
                  "max": 100,
                  "unit": "%"
                },
                {
                  "key": "duringEffortScale",
                  "label": "Durante · scala dello sforzo",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "duringEffort",
                  "label": "Durante · sforzo percepito",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "duringSymptoms",
                  "label": "Durante · sintomi riferiti",
                  "type": "textarea",
                  "maxLength": 4000
                },
                {
                  "key": "afterHeartRate",
                  "label": "Dopo · frequenza cardiaca",
                  "type": "number",
                  "min": 0,
                  "unit": "bpm"
                },
                {
                  "key": "afterSaturation",
                  "label": "Dopo · SpO₂",
                  "type": "number",
                  "min": 0,
                  "max": 100,
                  "unit": "%"
                },
                {
                  "key": "afterEffortScale",
                  "label": "Dopo · scala dello sforzo",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "afterEffort",
                  "label": "Dopo · sforzo percepito",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "afterSymptoms",
                  "label": "Dopo · sintomi riferiti",
                  "type": "textarea",
                  "maxLength": 4000
                },
                {
                  "key": "recoveryHeartRate",
                  "label": "Recupero · frequenza cardiaca",
                  "type": "number",
                  "min": 0,
                  "unit": "bpm"
                },
                {
                  "key": "recoverySaturation",
                  "label": "Recupero · SpO₂",
                  "type": "number",
                  "min": 0,
                  "max": 100,
                  "unit": "%"
                },
                {
                  "key": "recoveryEffortScale",
                  "label": "Recupero · scala dello sforzo",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "recoveryEffort",
                  "label": "Recupero · sforzo percepito",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "recoverySymptoms",
                  "label": "Recupero · sintomi riferiti",
                  "type": "textarea",
                  "maxLength": 4000
                },
                {
                  "key": "protocol",
                  "label": "Protocollo utilizzato",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "recovery",
                  "label": "Recupero osservato",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "source",
                  "label": "Fonte",
                  "type": "choice",
                  "options": [
                    {
                      "value": "PATIENT",
                      "label": "Paziente",
                      "icon": "person"
                    },
                    {
                      "value": "CAREGIVER",
                      "label": "Caregiver",
                      "icon": "supervisor_account"
                    },
                    {
                      "value": "PROFESSIONAL",
                      "label": "Professionista",
                      "icon": "medical_services"
                    },
                    {
                      "value": "DOCUMENT",
                      "label": "Documento",
                      "icon": "description"
                    }
                  ]
                },
                {
                  "key": "reviewedOn",
                  "label": "Data della prova",
                  "type": "date"
                },
                {
                  "key": "notes",
                  "label": "Condizioni, interruzioni e sintomi",
                  "type": "textarea",
                  "maxLength": 4000
                },
                {
                  "key": "linkedRecordId",
                  "label": "ID di una prova già registrata",
                  "type": "text",
                  "maxLength": 100
                }
              ],
              "recordLabel": "Prova"
            }
          ]
        }
      ]
    },
    "walk": {
      "scope": "FINDING",
      "label": "Cammino",
      "icon": "directions_walk",
      "groups": [
        {
          "title": "Prove e condizioni",
          "fields": [
            {
              "key": "trials",
              "label": "Prove registrate",
              "type": "records",
              "maxItems": 200,
              "fields": [
                {
                  "key": "course",
                  "label": "Percorso / condizioni",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "aid",
                  "label": "Ausili utilizzati",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "duration",
                  "label": "Tempo registrato",
                  "type": "number",
                  "min": 0,
                  "unit": "s",
                  "stopwatch": true
                },
                {
                  "key": "distance",
                  "label": "Distanza percorsa",
                  "type": "number",
                  "min": 0,
                  "unit": "m"
                },
                {
                  "key": "assistance",
                  "label": "Aiuto di una persona",
                  "type": "choice",
                  "options": [
                    {
                      "value": "NONE",
                      "label": "Senza assistenza"
                    },
                    {
                      "value": "SUPERVISION",
                      "label": "Supervisione"
                    },
                    {
                      "value": "PHYSICAL",
                      "label": "Assistenza fisica"
                    }
                  ]
                },
                {
                  "key": "pauses",
                  "label": "Numero di pause",
                  "type": "number",
                  "min": 0,
                  "integer": true
                },
                {
                  "key": "stopReason",
                  "label": "Motivo di arresto",
                  "type": "choice",
                  "options": [
                    {
                      "value": "COMPLETED",
                      "label": "Prova conclusa"
                    },
                    {
                      "value": "PAIN",
                      "label": "Dolore riferito"
                    },
                    {
                      "value": "FATIGUE",
                      "label": "Fatica riferita"
                    },
                    {
                      "value": "OTHER",
                      "label": "Altro motivo"
                    }
                  ]
                },
                {
                  "key": "beforeHeartRate",
                  "label": "Prima · frequenza cardiaca",
                  "type": "number",
                  "min": 0,
                  "unit": "bpm"
                },
                {
                  "key": "beforeSaturation",
                  "label": "Prima · SpO₂",
                  "type": "number",
                  "min": 0,
                  "max": 100,
                  "unit": "%"
                },
                {
                  "key": "beforeEffortScale",
                  "label": "Prima · scala dello sforzo",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "beforeEffort",
                  "label": "Prima · sforzo percepito",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "beforeSymptoms",
                  "label": "Prima · sintomi riferiti",
                  "type": "textarea",
                  "maxLength": 4000
                },
                {
                  "key": "duringHeartRate",
                  "label": "Durante · frequenza cardiaca",
                  "type": "number",
                  "min": 0,
                  "unit": "bpm"
                },
                {
                  "key": "duringSaturation",
                  "label": "Durante · SpO₂",
                  "type": "number",
                  "min": 0,
                  "max": 100,
                  "unit": "%"
                },
                {
                  "key": "duringEffortScale",
                  "label": "Durante · scala dello sforzo",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "duringEffort",
                  "label": "Durante · sforzo percepito",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "duringSymptoms",
                  "label": "Durante · sintomi riferiti",
                  "type": "textarea",
                  "maxLength": 4000
                },
                {
                  "key": "afterHeartRate",
                  "label": "Dopo · frequenza cardiaca",
                  "type": "number",
                  "min": 0,
                  "unit": "bpm"
                },
                {
                  "key": "afterSaturation",
                  "label": "Dopo · SpO₂",
                  "type": "number",
                  "min": 0,
                  "max": 100,
                  "unit": "%"
                },
                {
                  "key": "afterEffortScale",
                  "label": "Dopo · scala dello sforzo",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "afterEffort",
                  "label": "Dopo · sforzo percepito",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "afterSymptoms",
                  "label": "Dopo · sintomi riferiti",
                  "type": "textarea",
                  "maxLength": 4000
                },
                {
                  "key": "recoveryHeartRate",
                  "label": "Recupero · frequenza cardiaca",
                  "type": "number",
                  "min": 0,
                  "unit": "bpm"
                },
                {
                  "key": "recoverySaturation",
                  "label": "Recupero · SpO₂",
                  "type": "number",
                  "min": 0,
                  "max": 100,
                  "unit": "%"
                },
                {
                  "key": "recoveryEffortScale",
                  "label": "Recupero · scala dello sforzo",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "recoveryEffort",
                  "label": "Recupero · sforzo percepito",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "recoverySymptoms",
                  "label": "Recupero · sintomi riferiti",
                  "type": "textarea",
                  "maxLength": 4000
                },
                {
                  "key": "protocol",
                  "label": "Protocollo utilizzato",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "recovery",
                  "label": "Recupero osservato",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "source",
                  "label": "Fonte",
                  "type": "choice",
                  "options": [
                    {
                      "value": "PATIENT",
                      "label": "Paziente",
                      "icon": "person"
                    },
                    {
                      "value": "CAREGIVER",
                      "label": "Caregiver",
                      "icon": "supervisor_account"
                    },
                    {
                      "value": "PROFESSIONAL",
                      "label": "Professionista",
                      "icon": "medical_services"
                    },
                    {
                      "value": "DOCUMENT",
                      "label": "Documento",
                      "icon": "description"
                    }
                  ]
                },
                {
                  "key": "reviewedOn",
                  "label": "Data della prova",
                  "type": "date"
                },
                {
                  "key": "notes",
                  "label": "Condizioni, interruzioni e sintomi",
                  "type": "textarea",
                  "maxLength": 4000
                },
                {
                  "key": "linkedRecordId",
                  "label": "ID di una prova già registrata",
                  "type": "text",
                  "maxLength": 100
                }
              ],
              "recordLabel": "Prova"
            }
          ]
        }
      ]
    },
    "step": {
      "scope": "FINDING",
      "label": "Gradino",
      "icon": "directions_walk",
      "groups": [
        {
          "title": "Prove e condizioni",
          "fields": [
            {
              "key": "trials",
              "label": "Prove registrate",
              "type": "records",
              "maxItems": 200,
              "fields": [
                {
                  "key": "course",
                  "label": "Condizioni del gradino",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "aid",
                  "label": "Ausili utilizzati",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "direction",
                  "label": "Gesto sul gradino",
                  "type": "choice",
                  "options": [
                    {
                      "value": "DESCENT",
                      "label": "Discesa"
                    },
                    {
                      "value": "ASCENT",
                      "label": "Salita"
                    },
                    {
                      "value": "BOTH",
                      "label": "Salita e discesa"
                    },
                    {
                      "value": "OTHER",
                      "label": "Altro"
                    }
                  ]
                },
                {
                  "key": "side",
                  "label": "Lato in appoggio",
                  "type": "choice",
                  "options": [
                    {
                      "value": "RIGHT",
                      "label": "Destro"
                    },
                    {
                      "value": "LEFT",
                      "label": "Sinistro"
                    }
                  ]
                },
                {
                  "key": "height",
                  "label": "Altezza del gradino",
                  "type": "number",
                  "min": 0,
                  "unit": "cm"
                },
                {
                  "key": "repetitions",
                  "label": "Ripetizioni eseguite",
                  "type": "number",
                  "min": 0,
                  "integer": true
                },
                {
                  "key": "execution",
                  "label": "Esecuzione",
                  "type": "choice",
                  "options": [
                    {
                      "value": "COMPLETED",
                      "label": "Completata"
                    },
                    {
                      "value": "PARTIAL",
                      "label": "Parziale"
                    },
                    {
                      "value": "NOT_POSSIBLE",
                      "label": "Non eseguibile"
                    }
                  ]
                },
                {
                  "key": "pain",
                  "label": "Dolore durante la prova · 0–10",
                  "type": "scale",
                  "min": 0,
                  "max": 10
                },
                {
                  "key": "usualSymptom",
                  "label": "Riproduce il sintomo abituale?",
                  "type": "choice",
                  "options": [
                    {
                      "value": "YES",
                      "label": "Sì",
                      "icon": "check"
                    },
                    {
                      "value": "NO",
                      "label": "No",
                      "icon": "close"
                    },
                    {
                      "value": "UNKNOWN",
                      "label": "Non sa / non valutabile",
                      "icon": "help_outline"
                    }
                  ]
                },
                {
                  "key": "phase",
                  "label": "Fase osservata",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "segment",
                  "label": "Segmento osservato",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "control",
                  "label": "Controllo, compensi e condizioni",
                  "type": "textarea",
                  "maxLength": 4000
                },
                {
                  "key": "duration",
                  "label": "Tempo registrato",
                  "type": "number",
                  "min": 0,
                  "unit": "s",
                  "stopwatch": true
                },
                {
                  "key": "support",
                  "label": "Sostegno esterno",
                  "type": "choice",
                  "options": [
                    {
                      "value": "NONE",
                      "label": "Senza appoggio"
                    },
                    {
                      "value": "EXTERNAL",
                      "label": "Con sostegno esterno"
                    }
                  ]
                },
                {
                  "key": "assistance",
                  "label": "Aiuto di una persona",
                  "type": "choice",
                  "options": [
                    {
                      "value": "NONE",
                      "label": "Senza assistenza"
                    },
                    {
                      "value": "SUPERVISION",
                      "label": "Supervisione"
                    },
                    {
                      "value": "PHYSICAL",
                      "label": "Assistenza fisica"
                    }
                  ]
                },
                {
                  "key": "pauses",
                  "label": "Numero di pause",
                  "type": "number",
                  "min": 0,
                  "integer": true
                },
                {
                  "key": "stopReason",
                  "label": "Motivo di arresto",
                  "type": "choice",
                  "options": [
                    {
                      "value": "COMPLETED",
                      "label": "Prova conclusa"
                    },
                    {
                      "value": "PAIN",
                      "label": "Dolore riferito"
                    },
                    {
                      "value": "FATIGUE",
                      "label": "Fatica riferita"
                    },
                    {
                      "value": "OTHER",
                      "label": "Altro motivo"
                    }
                  ]
                },
                {
                  "key": "beforeHeartRate",
                  "label": "Prima · frequenza cardiaca",
                  "type": "number",
                  "min": 0,
                  "unit": "bpm"
                },
                {
                  "key": "beforeSaturation",
                  "label": "Prima · SpO₂",
                  "type": "number",
                  "min": 0,
                  "max": 100,
                  "unit": "%"
                },
                {
                  "key": "beforeEffortScale",
                  "label": "Prima · scala dello sforzo",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "beforeEffort",
                  "label": "Prima · sforzo percepito",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "beforeSymptoms",
                  "label": "Prima · sintomi riferiti",
                  "type": "textarea",
                  "maxLength": 4000
                },
                {
                  "key": "duringHeartRate",
                  "label": "Durante · frequenza cardiaca",
                  "type": "number",
                  "min": 0,
                  "unit": "bpm"
                },
                {
                  "key": "duringSaturation",
                  "label": "Durante · SpO₂",
                  "type": "number",
                  "min": 0,
                  "max": 100,
                  "unit": "%"
                },
                {
                  "key": "duringEffortScale",
                  "label": "Durante · scala dello sforzo",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "duringEffort",
                  "label": "Durante · sforzo percepito",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "duringSymptoms",
                  "label": "Durante · sintomi riferiti",
                  "type": "textarea",
                  "maxLength": 4000
                },
                {
                  "key": "afterHeartRate",
                  "label": "Dopo · frequenza cardiaca",
                  "type": "number",
                  "min": 0,
                  "unit": "bpm"
                },
                {
                  "key": "afterSaturation",
                  "label": "Dopo · SpO₂",
                  "type": "number",
                  "min": 0,
                  "max": 100,
                  "unit": "%"
                },
                {
                  "key": "afterEffortScale",
                  "label": "Dopo · scala dello sforzo",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "afterEffort",
                  "label": "Dopo · sforzo percepito",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "afterSymptoms",
                  "label": "Dopo · sintomi riferiti",
                  "type": "textarea",
                  "maxLength": 4000
                },
                {
                  "key": "recoveryHeartRate",
                  "label": "Recupero · frequenza cardiaca",
                  "type": "number",
                  "min": 0,
                  "unit": "bpm"
                },
                {
                  "key": "recoverySaturation",
                  "label": "Recupero · SpO₂",
                  "type": "number",
                  "min": 0,
                  "max": 100,
                  "unit": "%"
                },
                {
                  "key": "recoveryEffortScale",
                  "label": "Recupero · scala dello sforzo",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "recoveryEffort",
                  "label": "Recupero · sforzo percepito",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "recoverySymptoms",
                  "label": "Recupero · sintomi riferiti",
                  "type": "textarea",
                  "maxLength": 4000
                },
                {
                  "key": "protocol",
                  "label": "Protocollo utilizzato",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "recovery",
                  "label": "Recupero osservato",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "source",
                  "label": "Fonte",
                  "type": "choice",
                  "options": [
                    {
                      "value": "PATIENT",
                      "label": "Paziente",
                      "icon": "person"
                    },
                    {
                      "value": "CAREGIVER",
                      "label": "Caregiver",
                      "icon": "supervisor_account"
                    },
                    {
                      "value": "PROFESSIONAL",
                      "label": "Professionista",
                      "icon": "medical_services"
                    },
                    {
                      "value": "DOCUMENT",
                      "label": "Documento",
                      "icon": "description"
                    }
                  ]
                },
                {
                  "key": "reviewedOn",
                  "label": "Data della prova",
                  "type": "date"
                },
                {
                  "key": "notes",
                  "label": "Condizioni, interruzioni e sintomi",
                  "type": "textarea",
                  "maxLength": 4000
                },
                {
                  "key": "linkedRecordId",
                  "label": "ID di una prova già registrata",
                  "type": "text",
                  "maxLength": 100
                }
              ],
              "recordLabel": "Prova"
            }
          ]
        }
      ]
    },
    "functionOther": {
      "scope": "FINDING",
      "label": "Altra prova funzionale",
      "icon": "directions_walk",
      "groups": [
        {
          "title": "Prove e condizioni",
          "fields": [
            {
              "key": "trials",
              "label": "Prove registrate",
              "type": "records",
              "maxItems": 200,
              "fields": [
                {
                  "key": "course",
                  "label": "Percorso / condizioni",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "aid",
                  "label": "Ausili utilizzati",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "duration",
                  "label": "Tempo registrato",
                  "type": "number",
                  "min": 0,
                  "unit": "s",
                  "stopwatch": true
                },
                {
                  "key": "distance",
                  "label": "Distanza percorsa",
                  "type": "number",
                  "min": 0,
                  "unit": "m"
                },
                {
                  "key": "assistance",
                  "label": "Aiuto di una persona",
                  "type": "choice",
                  "options": [
                    {
                      "value": "NONE",
                      "label": "Senza assistenza"
                    },
                    {
                      "value": "SUPERVISION",
                      "label": "Supervisione"
                    },
                    {
                      "value": "PHYSICAL",
                      "label": "Assistenza fisica"
                    }
                  ]
                },
                {
                  "key": "pauses",
                  "label": "Numero di pause",
                  "type": "number",
                  "min": 0,
                  "integer": true
                },
                {
                  "key": "stopReason",
                  "label": "Motivo di arresto",
                  "type": "choice",
                  "options": [
                    {
                      "value": "COMPLETED",
                      "label": "Prova conclusa"
                    },
                    {
                      "value": "PAIN",
                      "label": "Dolore riferito"
                    },
                    {
                      "value": "FATIGUE",
                      "label": "Fatica riferita"
                    },
                    {
                      "value": "OTHER",
                      "label": "Altro motivo"
                    }
                  ]
                },
                {
                  "key": "beforeHeartRate",
                  "label": "Prima · frequenza cardiaca",
                  "type": "number",
                  "min": 0,
                  "unit": "bpm"
                },
                {
                  "key": "beforeSaturation",
                  "label": "Prima · SpO₂",
                  "type": "number",
                  "min": 0,
                  "max": 100,
                  "unit": "%"
                },
                {
                  "key": "beforeEffortScale",
                  "label": "Prima · scala dello sforzo",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "beforeEffort",
                  "label": "Prima · sforzo percepito",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "beforeSymptoms",
                  "label": "Prima · sintomi riferiti",
                  "type": "textarea",
                  "maxLength": 4000
                },
                {
                  "key": "duringHeartRate",
                  "label": "Durante · frequenza cardiaca",
                  "type": "number",
                  "min": 0,
                  "unit": "bpm"
                },
                {
                  "key": "duringSaturation",
                  "label": "Durante · SpO₂",
                  "type": "number",
                  "min": 0,
                  "max": 100,
                  "unit": "%"
                },
                {
                  "key": "duringEffortScale",
                  "label": "Durante · scala dello sforzo",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "duringEffort",
                  "label": "Durante · sforzo percepito",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "duringSymptoms",
                  "label": "Durante · sintomi riferiti",
                  "type": "textarea",
                  "maxLength": 4000
                },
                {
                  "key": "afterHeartRate",
                  "label": "Dopo · frequenza cardiaca",
                  "type": "number",
                  "min": 0,
                  "unit": "bpm"
                },
                {
                  "key": "afterSaturation",
                  "label": "Dopo · SpO₂",
                  "type": "number",
                  "min": 0,
                  "max": 100,
                  "unit": "%"
                },
                {
                  "key": "afterEffortScale",
                  "label": "Dopo · scala dello sforzo",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "afterEffort",
                  "label": "Dopo · sforzo percepito",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "afterSymptoms",
                  "label": "Dopo · sintomi riferiti",
                  "type": "textarea",
                  "maxLength": 4000
                },
                {
                  "key": "recoveryHeartRate",
                  "label": "Recupero · frequenza cardiaca",
                  "type": "number",
                  "min": 0,
                  "unit": "bpm"
                },
                {
                  "key": "recoverySaturation",
                  "label": "Recupero · SpO₂",
                  "type": "number",
                  "min": 0,
                  "max": 100,
                  "unit": "%"
                },
                {
                  "key": "recoveryEffortScale",
                  "label": "Recupero · scala dello sforzo",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "recoveryEffort",
                  "label": "Recupero · sforzo percepito",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "recoverySymptoms",
                  "label": "Recupero · sintomi riferiti",
                  "type": "textarea",
                  "maxLength": 4000
                },
                {
                  "key": "protocol",
                  "label": "Protocollo utilizzato",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "recovery",
                  "label": "Recupero osservato",
                  "type": "text",
                  "maxLength": 4000
                },
                {
                  "key": "source",
                  "label": "Fonte",
                  "type": "choice",
                  "options": [
                    {
                      "value": "PATIENT",
                      "label": "Paziente",
                      "icon": "person"
                    },
                    {
                      "value": "CAREGIVER",
                      "label": "Caregiver",
                      "icon": "supervisor_account"
                    },
                    {
                      "value": "PROFESSIONAL",
                      "label": "Professionista",
                      "icon": "medical_services"
                    },
                    {
                      "value": "DOCUMENT",
                      "label": "Documento",
                      "icon": "description"
                    }
                  ]
                },
                {
                  "key": "reviewedOn",
                  "label": "Data della prova",
                  "type": "date"
                },
                {
                  "key": "notes",
                  "label": "Condizioni, interruzioni e sintomi",
                  "type": "textarea",
                  "maxLength": 4000
                },
                {
                  "key": "linkedRecordId",
                  "label": "ID di una prova già registrata",
                  "type": "text",
                  "maxLength": 100
                }
              ],
              "recordLabel": "Prova"
            }
          ]
        }
      ]
    },
    "clinicalTest": {
      "scope": "FINDING",
      "label": "Test clinico",
      "icon": "fact_check",
      "groups": [
        {
          "title": "Protocollo",
          "fields": [
            {
              "key": "name",
              "label": "Nome del test",
              "type": "text",
              "maxLength": 4000
            },
            {
              "key": "version",
              "label": "Versione / protocollo",
              "type": "text",
              "maxLength": 4000
            },
            {
              "key": "side",
              "label": "Lato",
              "type": "choice",
              "options": [
                {
                  "value": "RIGHT",
                  "label": "Destro"
                },
                {
                  "value": "LEFT",
                  "label": "Sinistro"
                },
                {
                  "value": "BILATERAL",
                  "label": "Bilaterale"
                },
                {
                  "value": "GENERAL",
                  "label": "Non lateralizzato"
                }
              ]
            },
            {
              "key": "reviewedOn",
              "label": "Data",
              "type": "date"
            }
          ]
        },
        {
          "title": "Esito della prova",
          "fields": [
            {
              "key": "outcome",
              "label": "Esito",
              "type": "choice",
              "options": [
                {
                  "value": "POSITIVE",
                  "label": "Positivo"
                },
                {
                  "value": "NEGATIVE",
                  "label": "Negativo"
                },
                {
                  "value": "INCONCLUSIVE",
                  "label": "Non conclusivo"
                },
                {
                  "value": "NOT_PERFORMED",
                  "label": "Non eseguito"
                }
              ]
            },
            {
              "key": "response",
              "label": "Risposta evocata e osservazioni",
              "type": "textarea",
              "maxLength": 4000
            },
            {
              "key": "conditions",
              "label": "Condizioni di esecuzione",
              "type": "textarea",
              "maxLength": 4000
            }
          ]
        }
      ]
    },
    "questionnaireOriginal": {
      "scope": "FINDING",
      "label": "Attività significative · domande originali",
      "icon": "quiz",
      "groups": [
        {
          "title": "Attività da recuperare",
          "fields": [
            {
              "key": "activity",
              "label": "Quale attività vorrebbe recuperare?",
              "type": "textarea",
              "maxLength": 4000
            }
          ],
          "questionKey": "activity"
        },
        {
          "title": "Difficoltà nell’attività",
          "fields": [
            {
              "key": "difficulty",
              "label": "Quale difficoltà descrive in questa attività?",
              "type": "textarea",
              "maxLength": 4000
            }
          ],
          "questionKey": "difficulty"
        },
        {
          "title": "Cambiamento riferito",
          "fields": [
            {
              "key": "change",
              "label": "Cosa è cambiato rispetto alla raccolta precedente?",
              "type": "textarea",
              "maxLength": 4000
            }
          ],
          "questionKey": "change"
        },
        {
          "title": "Fonte, data e note",
          "fields": [
            {
              "key": "source",
              "label": "Fonte della raccolta",
              "type": "choice",
              "options": [
                {
                  "value": "PATIENT",
                  "label": "Paziente",
                  "icon": "person"
                },
                {
                  "value": "CAREGIVER",
                  "label": "Caregiver",
                  "icon": "supervisor_account"
                },
                {
                  "value": "PROFESSIONAL",
                  "label": "Professionista",
                  "icon": "medical_services"
                },
                {
                  "value": "DOCUMENT",
                  "label": "Documento",
                  "icon": "description"
                }
              ]
            },
            {
              "key": "reviewedOn",
              "label": "Data della raccolta",
              "type": "date"
            },
            {
              "key": "notes",
              "label": "Note della raccolta",
              "type": "textarea",
              "maxLength": 4000
            }
          ],
          "collapsed": true
        }
      ],
      "presentation": "questionnaire",
      "description": "Raccolta descrittiva originale, non validata. Nessun punteggio viene calcolato; le risposte possono rimanere da raccogliere."
    },
    "questionnaireStructured": {
      "scope": "FINDING",
      "label": "Attività · questionario originale strutturato",
      "icon": "quiz",
      "groups": [
        {
          "title": "Domanda 1 di 5",
          "fields": [
            {
              "key": "q1Answer",
              "label": "Quale difficoltà descrivi oggi nel camminare per un breve tratto?",
              "type": "choice",
              "options": [
                {
                  "value": "NONE",
                  "label": "Nessuna"
                },
                {
                  "value": "MILD",
                  "label": "Lieve"
                },
                {
                  "value": "MODERATE",
                  "label": "Moderata"
                },
                {
                  "value": "HIGH",
                  "label": "Elevata"
                },
                {
                  "value": "UNABLE",
                  "label": "Non riesco"
                },
                {
                  "value": "NOT_PERFORMED",
                  "label": "Attività non svolta"
                }
              ]
            },
            {
              "key": "q1Note",
              "label": "Nota della risposta 1",
              "type": "textarea",
              "maxLength": 4000
            }
          ],
          "questionKey": "q1Answer"
        },
        {
          "title": "Domanda 2 di 5",
          "fields": [
            {
              "key": "q2Answer",
              "label": "Quale difficoltà descrivi oggi nell’alzarti da una seduta?",
              "type": "choice",
              "options": [
                {
                  "value": "NONE",
                  "label": "Nessuna"
                },
                {
                  "value": "MILD",
                  "label": "Lieve"
                },
                {
                  "value": "MODERATE",
                  "label": "Moderata"
                },
                {
                  "value": "HIGH",
                  "label": "Elevata"
                },
                {
                  "value": "UNABLE",
                  "label": "Non riesco"
                },
                {
                  "value": "NOT_PERFORMED",
                  "label": "Attività non svolta"
                }
              ]
            },
            {
              "key": "q2Note",
              "label": "Nota della risposta 2",
              "type": "textarea",
              "maxLength": 4000
            }
          ],
          "questionKey": "q2Answer"
        },
        {
          "title": "Domanda 3 di 5",
          "fields": [
            {
              "key": "q3Answer",
              "label": "Quale difficoltà descrivi oggi nel salire un gradino?",
              "type": "choice",
              "options": [
                {
                  "value": "NONE",
                  "label": "Nessuna"
                },
                {
                  "value": "MILD",
                  "label": "Lieve"
                },
                {
                  "value": "MODERATE",
                  "label": "Moderata"
                },
                {
                  "value": "HIGH",
                  "label": "Elevata"
                },
                {
                  "value": "UNABLE",
                  "label": "Non riesco"
                },
                {
                  "value": "NOT_PERFORMED",
                  "label": "Attività non svolta"
                }
              ]
            },
            {
              "key": "q3Note",
              "label": "Nota della risposta 3",
              "type": "textarea",
              "maxLength": 4000
            }
          ],
          "questionKey": "q3Answer"
        },
        {
          "title": "Domanda 4 di 5",
          "fields": [
            {
              "key": "q4Answer",
              "label": "Quale difficoltà descrivi oggi nel raggiungere un oggetto vicino?",
              "type": "choice",
              "options": [
                {
                  "value": "NONE",
                  "label": "Nessuna"
                },
                {
                  "value": "MILD",
                  "label": "Lieve"
                },
                {
                  "value": "MODERATE",
                  "label": "Moderata"
                },
                {
                  "value": "HIGH",
                  "label": "Elevata"
                },
                {
                  "value": "UNABLE",
                  "label": "Non riesco"
                },
                {
                  "value": "NOT_PERFORMED",
                  "label": "Attività non svolta"
                }
              ]
            },
            {
              "key": "q4Note",
              "label": "Nota della risposta 4",
              "type": "textarea",
              "maxLength": 4000
            }
          ],
          "questionKey": "q4Answer"
        },
        {
          "title": "Domanda 5 di 5",
          "fields": [
            {
              "key": "chosenActivity",
              "label": "Attività scelta",
              "type": "text",
              "maxLength": 240
            },
            {
              "key": "q5Answer",
              "label": "Quale difficoltà descrivi oggi in un’attività scelta da te?",
              "type": "choice",
              "options": [
                {
                  "value": "NONE",
                  "label": "Nessuna"
                },
                {
                  "value": "MILD",
                  "label": "Lieve"
                },
                {
                  "value": "MODERATE",
                  "label": "Moderata"
                },
                {
                  "value": "HIGH",
                  "label": "Elevata"
                },
                {
                  "value": "UNABLE",
                  "label": "Non riesco"
                },
                {
                  "value": "NOT_PERFORMED",
                  "label": "Attività non svolta"
                }
              ]
            },
            {
              "key": "q5Note",
              "label": "Nota della risposta 5",
              "type": "textarea",
              "maxLength": 4000
            }
          ],
          "questionKey": "q5Answer"
        },
        {
          "title": "Rispondente e modalità",
          "fields": [
            {
              "key": "respondent",
              "label": "Chi risponde?",
              "type": "choice",
              "options": [
                {
                  "value": "PATIENT",
                  "label": "Paziente"
                },
                {
                  "value": "CAREGIVER",
                  "label": "Caregiver"
                },
                {
                  "value": "OTHER",
                  "label": "Altro"
                }
              ]
            },
            {
              "key": "mode",
              "label": "Modalità di compilazione",
              "type": "choice",
              "options": [
                {
                  "value": "SELF",
                  "label": "Autocompilato"
                },
                {
                  "value": "INTERVIEW",
                  "label": "Intervista"
                },
                {
                  "value": "ASSISTED",
                  "label": "Compilazione assistita"
                },
                {
                  "value": "DOCUMENT",
                  "label": "Da documento"
                }
              ]
            }
          ],
          "collapsed": true
        },
        {
          "title": "Fonte, data e note",
          "fields": [
            {
              "key": "source",
              "label": "Fonte della raccolta",
              "type": "choice",
              "options": [
                {
                  "value": "PATIENT",
                  "label": "Paziente",
                  "icon": "person"
                },
                {
                  "value": "CAREGIVER",
                  "label": "Caregiver",
                  "icon": "supervisor_account"
                },
                {
                  "value": "PROFESSIONAL",
                  "label": "Professionista",
                  "icon": "medical_services"
                },
                {
                  "value": "DOCUMENT",
                  "label": "Documento",
                  "icon": "description"
                }
              ]
            },
            {
              "key": "reviewedOn",
              "label": "Data della raccolta",
              "type": "date"
            },
            {
              "key": "notes",
              "label": "Note della raccolta",
              "type": "textarea",
              "maxLength": 4000
            }
          ],
          "collapsed": true
        }
      ],
      "presentation": "questionnaire",
      "description": "Cinque domande originali dimostrative, non una scala validata. Nessun punteggio. Attività non svolta è una risposta esplicita; il vuoto indica una domanda ancora da raccogliere."
    },
    "externalQuestionnaire": {
      "scope": "FINDING",
      "label": "Risultato di questionario esterno",
      "icon": "assignment",
      "groups": [
        {
          "title": "Strumento e provenienza",
          "fields": [
            {
              "key": "name",
              "label": "Nome dello strumento",
              "type": "text",
              "maxLength": 4000
            },
            {
              "key": "version",
              "label": "Versione / lingua",
              "type": "text",
              "maxLength": 4000
            },
            {
              "key": "originalSource",
              "label": "Fonte originale / edizione",
              "type": "text",
              "maxLength": 4000
            },
            {
              "key": "documentId",
              "label": "ID del documento di origine",
              "type": "text",
              "maxLength": 100
            },
            {
              "key": "source",
              "label": "Origine del risultato",
              "type": "choice",
              "options": [
                {
                  "value": "PATIENT",
                  "label": "Paziente",
                  "icon": "person"
                },
                {
                  "value": "CAREGIVER",
                  "label": "Caregiver",
                  "icon": "supervisor_account"
                },
                {
                  "value": "PROFESSIONAL",
                  "label": "Professionista",
                  "icon": "medical_services"
                },
                {
                  "value": "DOCUMENT",
                  "label": "Documento",
                  "icon": "description"
                }
              ]
            },
            {
              "key": "reviewedOn",
              "label": "Data della compilazione",
              "type": "date"
            }
          ]
        },
        {
          "title": "Completezza e risultato",
          "fields": [
            {
              "key": "completion",
              "label": "Completezza dichiarata",
              "type": "choice",
              "options": [
                {
                  "value": "COMPLETE",
                  "label": "Completo"
                },
                {
                  "value": "PARTIAL",
                  "label": "Parziale"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Da verificare"
                }
              ]
            },
            {
              "key": "completedModules",
              "label": "Moduli compilati",
              "type": "text",
              "maxLength": 4000
            },
            {
              "key": "missingModules",
              "label": "Moduli non compilati",
              "type": "text",
              "maxLength": 4000
            },
            {
              "key": "reportedTotal",
              "label": "Totale riportato dalla fonte",
              "type": "number",
              "min": -1000000000,
              "max": 1000000000
            },
            {
              "key": "scoreUnit",
              "label": "Unità / scala del risultato",
              "type": "text",
              "maxLength": 4000
            },
            {
              "key": "reportedInterpretation",
              "label": "Interpretazione riportata dalla fonte",
              "type": "textarea",
              "maxLength": 4000
            },
            {
              "key": "notes",
              "label": "Note e informazioni da verificare",
              "type": "textarea",
              "maxLength": 4000
            }
          ]
        }
      ],
      "description": "Trascrizione esplicita di un risultato esterno. Conserva la fonte originale: nessuno scoring, nessuna ricostruzione delle risposte o equivalenza tra versioni."
    },
    "historyCategory": {
      "scope": "HISTORY",
      "label": "Categoria anamnestica",
      "icon": "history",
      "groups": [
        {
          "title": "Stato della categoria",
          "fields": [
            {
              "key": "state",
              "label": "Raccolta della categoria",
              "type": "choice",
              "options": [
                {
                  "value": "NONE_REPORTED",
                  "label": "Nessuno riferito"
                },
                {
                  "value": "UNKNOWN",
                  "label": "Non sa"
                },
                {
                  "value": "TO_VERIFY",
                  "label": "Da verificare"
                },
                {
                  "value": "NOT_COLLECTED",
                  "label": "Non raccolto"
                },
                {
                  "value": "RECORDED",
                  "label": "Informazioni raccolte"
                }
              ]
            },
            {
              "key": "source",
              "label": "Fonte della categoria",
              "type": "choice",
              "options": [
                {
                  "value": "PATIENT",
                  "label": "Paziente",
                  "icon": "person"
                },
                {
                  "value": "CAREGIVER",
                  "label": "Caregiver",
                  "icon": "supervisor_account"
                },
                {
                  "value": "PROFESSIONAL",
                  "label": "Professionista",
                  "icon": "medical_services"
                },
                {
                  "value": "DOCUMENT",
                  "label": "Documento",
                  "icon": "description"
                }
              ]
            },
            {
              "key": "reviewedOn",
              "label": "Data di revisione",
              "type": "date"
            },
            {
              "key": "notes",
              "label": "Note della categoria",
              "type": "textarea",
              "maxLength": 4000
            }
          ]
        },
        {
          "title": "Voci registrate",
          "fields": [
            {
              "key": "records",
              "label": "Informazioni raccolte",
              "type": "records",
              "maxItems": 200,
              "fields": [
                {
                  "key": "title",
                  "label": "Titolo / informazione",
                  "type": "text",
                  "maxLength": 240,
                  "required": true
                },
                {
                  "key": "periodRecall",
                  "label": "Periodo riferito",
                  "type": "choice",
                  "options": [
                    {
                      "value": "KNOWN",
                      "label": "Noto"
                    },
                    {
                      "value": "UNKNOWN",
                      "label": "Non ricorda"
                    }
                  ]
                },
                {
                  "key": "period",
                  "label": "Data o periodo",
                  "type": "text",
                  "maxLength": 4000,
                  "inactiveWhen": [
                    {
                      "key": "periodRecall",
                      "values": [
                        "UNKNOWN"
                      ]
                    }
                  ]
                },
                {
                  "key": "source",
                  "label": "Fonte di questa voce",
                  "type": "choice",
                  "options": [
                    {
                      "value": "PATIENT",
                      "label": "Paziente",
                      "icon": "person"
                    },
                    {
                      "value": "CAREGIVER",
                      "label": "Caregiver",
                      "icon": "supervisor_account"
                    },
                    {
                      "value": "PROFESSIONAL",
                      "label": "Professionista",
                      "icon": "medical_services"
                    },
                    {
                      "value": "DOCUMENT",
                      "label": "Documento",
                      "icon": "description"
                    }
                  ]
                },
                {
                  "key": "reviewedOn",
                  "label": "Data della raccolta della voce",
                  "type": "date"
                },
                {
                  "key": "description",
                  "label": "Descrizione",
                  "type": "textarea",
                  "maxLength": 4000
                },
                {
                  "key": "notes",
                  "label": "Note",
                  "type": "textarea",
                  "maxLength": 4000
                }
              ],
              "recordLabel": "Voce"
            }
          ]
        }
      ]
    }
  }
};
