import { PageTop, Section } from '../components/ui'
import { useI18n } from '../i18n'

/* Method and sources, in plain language. Kept next to the code that implements it (backend/app/predictions.py,
   backend/app/insights.py): change both together. */

const content = {
  fr: [
    {
      title: 'Votre cycle',
      body: [
        'Le cycle commence le premier jour de vrais saignements et se termine la veille des règles suivantes. Selene calcule la durée habituelle avec la moyenne de vos 6 derniers cycles.',
        'Un cycle très différent des autres (plus de 1,6 fois ou moins de 0,6 fois la médiane de vos cycles) est le plus souvent dû à des règles oubliées ou notées en trop : il est affiché mais pas utilisé pour les prévisions.',
        'La date des prochaines règles est donnée avec une fourchette qui dépend de la variabilité de vos propres cycles.',
      ],
    },
    {
      title: 'Ovulation et fenêtre fertile',
      body: [
        'Une grossesse n’est possible que lors de rapports dans les 5 jours qui précèdent l’ovulation et le jour de l’ovulation ; les chances sont les plus élevées les 2 jours précédents et le jour même (Wilcox 1995). Selene ajoute le jour suivant l’ovulation par prudence.',
        'Sans autre signe, l’ovulation est estimée à 14 jours avant les prochaines règles (la phase lutéale). C’est une convention : l’ovulation se décale réellement d’un cycle à l’autre, même chez les personnes réglées (Wilcox 2000, Bull 2019). La fenêtre est donc élargie selon la variabilité de vos cycles.',
        'Les signes que vous notez sont prioritaires sur le calendrier : une hausse durable de la température confirme l’ovulation (règle symptothermique « 3 au-dessus de 6 » : 3 mesures au-dessus des 6 précédentes, la 3e d’au moins 0,2 °C) ; un test LH positif annonce une ovulation probable dans les 1 à 2 jours (Selene retient le lendemain) ; une glaire aqueuse ou en blanc d’œuf signale des jours fertiles.',
        'Les mesures marquées « inhabituelles » (maladie, alcool, nuit courte, autre heure) sont ignorées, comme le recommandent les méthodes symptothermiques.',
        'Quand la température a confirmé l’ovulation sur au moins 2 cycles, Selene utilise votre propre durée de phase lutéale plutôt que 14 jours : elle varie d’une personne à l’autre (en moyenne 12 à 13 jours dans les grandes études, Fehring 2006, Bull 2019).',
      ],
    },
    {
      title: 'Objectif « éviter une grossesse »',
      body: [
        'Avec au moins 6 cycles notés, la fenêtre est aussi élargie selon la règle du calendrier de l’OMS : du jour (cycle le plus court − 18) au jour (cycle le plus long − 11).',
        'Selene n’est pas une méthode de contraception. Les méthodes d’observation de la fertilité demandent une formation, et leur efficacité en pratique courante est inférieure à celle des contraceptifs de longue durée comme le DIU ou l’implant ; les « jours de fertilité basse » ne sont jamais garantis sans risque.',
      ],
    },
    {
      title: 'Situations particulières',
      body: [
        'Contraception hormonale : elle bloque ou modifie l’ovulation et les saignements sous pilule sont des saignements de privation. Selene n’estime donc ni l’ovulation ni la fenêtre fertile.',
        'Test de grossesse positif : les prévisions sont mises en pause jusqu’à vos prochaines règles. La plupart des tests sont fiables dès le premier jour de retard.',
        'Post-partum, allaitement, périménopause ou après l’arrêt d’une contraception hormonale, les cycles sont souvent irréguliers : les prévisions sont alors peu fiables.',
      ],
    },
    {
      title: 'Santé du cycle',
      body: [
        'Les repères affichés sont ceux de la FIGO (2018) pour les adultes : cycle de 24 à 38 jours, règles de 8 jours au plus, écart entre le cycle le plus court et le plus long de 7 à 9 jours au plus selon l’âge, et absence de règles au-delà de 90 jours. Ils servent à repérer ce qui mérite d’en parler à un·e professionnel·le, pas à poser un diagnostic.',
      ],
    },
  ],
  en: [
    {
      title: 'Your cycle',
      body: [
        'A cycle starts on the first day of real bleeding and ends the day before the next period. Selene uses the average of your last 6 cycles as your usual length.',
        'A cycle very different from the others (more than 1.6× or less than 0.6× the median of your cycles) is most often a missed or extra entry: it is shown but not used for predictions.',
        'Your next period comes with a range based on how much your own cycles vary.',
      ],
    },
    {
      title: 'Ovulation and the fertile window',
      body: [
        'Pregnancy is only possible from intercourse in the 5 days before ovulation and on ovulation day; chances are highest in the 2 days before and on the day itself (Wilcox 1995). Selene adds the day after ovulation as a safety margin.',
        'Without other signs, ovulation is estimated 14 days before the next period (the luteal phase). This is a convention: ovulation really moves from cycle to cycle, even in regular cycles (Wilcox 2000, Bull 2019), so the window is widened according to how much your cycles vary.',
        'Signs you log take priority over the calendar: a sustained temperature rise confirms ovulation (symptothermal “3 over 6” rule: 3 readings above the previous 6, the 3rd at least 0.2 °C higher); a positive LH test means ovulation is likely within 1 to 2 days (Selene uses the next day); watery or egg-white mucus signals fertile days.',
        'Readings marked “unusual” (illness, alcohol, short night, different time) are ignored, as symptothermal methods recommend.',
        'Once your temperature has confirmed ovulation in at least 2 cycles, Selene uses your own luteal phase length instead of 14 days: it differs between people (on average 12 to 13 days in large studies, Fehring 2006, Bull 2019).',
      ],
    },
    {
      title: '“Avoid pregnancy” goal',
      body: [
        'With at least 6 logged cycles, the window is also widened with the WHO calendar rule: from day (shortest cycle − 18) to day (longest cycle − 11).',
        'Selene is not a contraceptive method. Fertility awareness methods require training, and in typical use they are less effective than long-acting contraceptives such as IUDs or implants; “low fertility” days are never guaranteed to be risk-free.',
      ],
    },
    {
      title: 'Special situations',
      body: [
        'Hormonal contraception blocks or changes ovulation, and bleeding on the pill is withdrawal bleeding. Selene therefore estimates neither ovulation nor the fertile window.',
        'Positive pregnancy test: predictions pause until your next period. Most tests work from the first day of a missed period.',
        'After childbirth, while breastfeeding, in perimenopause or after stopping hormonal contraception, cycles are often irregular and predictions unreliable.',
      ],
    },
    {
      title: 'Cycle health',
      body: [
        'The reference ranges are those of FIGO (2018) for adults: cycles of 24 to 38 days, periods of up to 8 days, a difference of at most 7 to 9 days (depending on age) between the shortest and longest cycle, and no period for more than 90 days. They help spot what is worth discussing with a professional; they are not a diagnosis.',
      ],
    },
  ],
}

const refs = [
  'Munro MG, Critchley HOD, Fraser IS; FIGO Menstrual Disorders Committee. The two FIGO systems for normal and abnormal uterine bleeding symptoms and classification of causes of abnormal uterine bleeding in the reproductive years: 2018 revisions. Int J Gynecol Obstet. 2018;143:393–408.',
  'ACOG Committee Opinion No. 651. Menstruation in girls and adolescents: using the menstrual cycle as a vital sign. Obstet Gynecol. 2015;126:e143–6.',
  'Wilcox AJ, Weinberg CR, Baird DD. Timing of sexual intercourse in relation to ovulation. N Engl J Med. 1995;333:1517–21.',
  'Wilcox AJ, Dunson D, Baird DD. The timing of the “fertile window” in the menstrual cycle: day specific estimates from a prospective study. BMJ. 2000;321:1259–62.',
  'Bull JR, Rowland SP, Scherwitzl EB, et al. Real-world menstrual cycle characteristics of more than 600,000 menstrual cycles. NPJ Digit Med. 2019;2:83.',
  'Fehring RJ, Schneider M, Raviele K. Variability in the phases of the menstrual cycle. J Obstet Gynecol Neonatal Nurs. 2006;35:376–84.',
  'Frank-Herrmann P, Heil J, Gnoth C, et al. The effectiveness of a fertility awareness based method to avoid pregnancy in relation to a couple’s sexual behaviour during the fertile time. Hum Reprod. 2007;22:1310–9.',
  'World Health Organization. Family Planning: A Global Handbook for Providers, 2022 update. Chapter “Fertility awareness methods”.',
  'NHS. Doing a pregnancy test; Trying to get pregnant (ovulation tests).',
]

export default function About() {
  const { t, locale } = useI18n()
  return (
    <main className="page">
      <PageTop title={t('about.title')} />
      {content[locale].map((s) => (
        <Section key={s.title} title={s.title}>
          <div className="card prose">
            {s.body.map((p) => <p key={p.slice(0, 40)}>{p}</p>)}
          </div>
        </Section>
      ))}
      <Section title={locale === 'fr' ? 'Sources' : 'References'}>
        <div className="card">
          <ol className="refs">
            {refs.map((r) => <li key={r}>{r}</li>)}
          </ol>
        </div>
      </Section>
      <p className="disclaimer">{t('today.disclaimer')}</p>
    </main>
  )
}
