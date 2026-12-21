export type DiagnosticSeverity = 'error' | 'warning' | 'info'

export interface DiagnosticContext {
  module: string
  action: string
  severity?: DiagnosticSeverity
}

export interface AppDiagnostic {
  id: string
  severity: DiagnosticSeverity
  module: string
  action: string
  title: string
  summary: string
  probableCause: string
  recommendedAction: string
  code?: string
  status?: number
  technicalMessage?: string
  hint?: string
  occurredAt: string
}

type ErrorRecord = Record<string, unknown>

function asRecord(value: unknown): ErrorRecord {
  return value !== null && typeof value === 'object'
    ? value as ErrorRecord
    : {}
}

function firstText(...values: unknown[]): string {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim()
    if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  }
  return ''
}

function referenceId(): string {
  return `MW-${Date.now().toString(36).toUpperCase()}`
}

/**
 * Converts Supabase/PostgREST, Edge Function and browser errors into
 * actionable Swahili diagnostics. The raw technical message is kept
 * separately so the main explanation remains clear to the user.
 */
export function createDiagnostic(
  error: unknown,
  context: DiagnosticContext,
): AppDiagnostic {
  const source = asRecord(error)
  const nested = asRecord(source.context)
  const cause = asRecord(source.cause)
  const code = firstText(source.code, source.statusCode, cause.code)
  const technicalMessage = firstText(
    source.message,
    source.error,
    typeof error === 'string' ? error : '',
    cause.message,
  )
  const hint = firstText(source.hint, nested.hint)
  const statusValue = source.status ?? source.statusCode ?? nested.status
  const parsedStatus = Number(statusValue)
  const status = Number.isFinite(parsedStatus) && parsedStatus > 0
    ? parsedStatus
    : undefined
  const normalizedCode = code.toUpperCase()
  const message = technicalMessage.toLowerCase()
  const severity = context.severity ?? 'error'

  let title = severity === 'warning' ? 'Tafadhali kagua taarifa' : 'Tatizo limetokea'
  let summary = technicalMessage || 'Mfumo umeshindwa kukamilisha ombi.'
  let probableCause = 'Chanzo hakijatambuliwa moja kwa moja kutokana na taarifa zilizopokelewa.'
  let recommendedAction = 'Jaribu tena. Tatizo likijirudia, tuma namba ya rejea na maelezo ya kiufundi kwa msimamizi wa mfumo.'

  if (
    normalizedCode === 'MWISECO_SESSION_REQUIRED' ||
    status === 401 ||
    message.includes('session imeisha') ||
    message.includes('kikao cha katibu')
  ) {
    title = 'Kikao cha Secretary kimeisha'
    summary = 'Mfumo haujakubali ombi kwa sababu kikao cha Katibu hakipo au muda wake umeisha.'
    probableCause = 'Umetoka kwenye akaunti, kikao kimeisha, au token ya kikao haijathibitishwa.'
    recommendedAction = 'Ingia tena kwenye mfumo wa Secretary, kisha rudia hatua hiyo.'
  } else if (
    normalizedCode === 'SUBSCRIPTION_REQUIRED' ||
    status === 402 ||
    message.includes('kifurushi hai')
  ) {
    title = 'Kifurushi cha Secretary kinahitaji kuhakikiwa'
    summary = 'Mfumo umesimamisha hatua hii kwa sababu haujathibitisha kifurushi hai.'
    probableCause = 'Usajili wa Secretary unaweza kuwa umeisha au hali ya malipo haijathibitishwa.'
    recommendedAction = 'Fungua sehemu ya Malipo na Subscription, hakiki hali ya kifurushi, kisha jaribu tena.'
  } else if (normalizedCode === '42501') {
    title = 'Ruhusa ya database imekataa ombi'
    summary = 'Ombi limefika kwenye database lakini ruhusa inayohitajika haijakubaliwa.'
    probableCause = 'Kikao au kiwango cha ruhusa hakitoshi, au sera ya usalama ya database (RLS) imezuia kitendo.'
    recommendedAction = 'Ingia tena. Ikiwa bado inatokea, msimamizi akague sera ya ruhusa ya kitendo hiki kwa kutumia namba ya rejea.'
  } else if (normalizedCode === '23505') {
    title = 'Taarifa inayofanana tayari ipo'
    summary = 'Database imekataa kuhifadhi kwa sababu thamani inayotakiwa iwe ya kipekee inafanana na rekodi iliyopo.'
    probableCause = 'Huenda rekodi yenye namba, kitambulisho au thamani hiyo tayari imeingizwa.'
    recommendedAction = 'Kagua orodha iliyopo na utafute rekodi inayofanana kabla ya kujaribu tena.'
  } else if (normalizedCode === '23503') {
    title = 'Taarifa inayohusiana haijapatikana'
    summary = 'Rekodi hii inategemea taarifa nyingine ambayo haipo au haikubaliki.'
    probableCause = 'Kitambulisho cha mwalimu, somo, kidato au rekodi inayounganishwa kinaweza kuwa si sahihi au kimeondolewa.'
    recommendedAction = 'Thibitisha kwanza taarifa zinazohusishwa na rekodi hii, kisha rudia kuhifadhi.'
  } else if (normalizedCode === '23502') {
    title = 'Taarifa ya lazima haijajazwa'
    summary = 'Database imepokea sehemu ya taarifa bila thamani inayohitajika.'
    probableCause = 'Kuna sehemu ya lazima ambayo haijatumwa au thamani yake ni tupu.'
    recommendedAction = 'Kagua sehemu zote zenye alama ya lazima na ujaze taarifa zinazokosekana.'
  } else if (normalizedCode === '23514') {
    title = 'Taarifa haijakidhi masharti ya mfumo'
    summary = 'Thamani iliyotumwa haijakidhi kanuni ya uthibitishaji ya database.'
    probableCause = 'Thamani iko nje ya mipaka au chaguo linalokubalika kwa sehemu hiyo.'
    recommendedAction = 'Kagua thamani zilizoingizwa na tumia chaguo linaloruhusiwa kwenye fomu.'
  } else if (normalizedCode === '22P02') {
    title = 'Muundo wa taarifa si sahihi'
    summary = 'Aina ya taarifa iliyotumwa haitambuliki na database.'
    probableCause = 'Namba, tarehe au kitambulisho kinaweza kuwa katika muundo usiotarajiwa.'
    recommendedAction = 'Kagua muundo wa kila thamani, hasa tarehe, namba na vitambulisho, kisha ujaribu tena.'
  } else if (normalizedCode === '22001') {
    title = 'Taarifa imezidi urefu unaoruhusiwa'
    summary = 'Angalau sehemu moja ina maandishi marefu kuliko kiwango kinachokubaliwa.'
    probableCause = 'Maandishi yaliyoingizwa yamezidi urefu uliowekwa kwa sehemu hiyo.'
    recommendedAction = 'Punguza maandishi kwenye sehemu husika kisha hifadhi tena.'
  } else if (normalizedCode === '42P01' || normalizedCode === '42703') {
    title = 'Muundo wa database hauendani na programu'
    summary = 'Programu imetaja jedwali au safu ambayo haijatambuliwa na database.'
    probableCause = 'Migration inaweza kuwa haijatumika, au programu na database zina matoleo tofauti.'
    recommendedAction = 'Usijaribu kubadilisha database kwa mkono. Msimamizi akague migrations na toleo la deployment.'
  } else if (normalizedCode === 'PGRST116') {
    title = 'Rekodi lengwa haijapatikana au si ya kipekee'
    summary = 'Ombi lilitarajia rekodi moja lakini database haikurudisha rekodi moja pekee.'
    probableCause = 'Rekodi inaweza kuwa haipo tena, au kigezo cha utafutaji hakitambui rekodi moja tu.'
    recommendedAction = 'Onyesha upya orodha, chagua rekodi tena na rudia hatua hiyo.'
  } else if (
    normalizedCode === 'MWISECO_PROXY_ERROR' &&
    (message.includes('resource is not allowed') || status === 403)
  ) {
    title = 'Kitendo hiki hakijaidhinishwa'
    summary = 'Seva ya Secretary imezuia ombi hili kwa mujibu wa ruhusa za mfumo.'
    probableCause = 'Kitendo au rasilimali hii haipo kwenye orodha ya shughuli zinazoruhusiwa kwa akaunti hii.'
    recommendedAction = 'Usijaribu kuzunguka ulinzi wa mfumo. Msimamizi akague ruhusa ya kitendo husika.'
  } else if (
    source.name === 'AbortError' ||
    source.name === 'TimeoutError' ||
    message.includes('timed out') ||
    message.includes('timeout')
  ) {
    title = 'Ombi limechukua muda mrefu bila kukamilika'
    summary = 'Mfumo haukupokea jibu ndani ya muda ulioruhusiwa.'
    probableCause = 'Muunganisho wa intaneti au huduma ya seva unaweza kuwa wa polepole kwa sasa.'
    recommendedAction = 'Subiri muunganisho uwe thabiti, hakiki kama taarifa hazijahifadhiwa tayari, kisha ujaribu tena.'
  } else if (
    source.name === 'TypeError' ||
    source.name === 'FunctionsFetchError' ||
    source.name === 'FunctionsRelayError' ||
    message.includes('failed to fetch') ||
    message.includes('network request failed') ||
    message.includes('load failed') ||
    message.includes('networkerror')
  ) {
    title = 'Muunganisho wa seva haujapatikana'
    summary = 'Kivinjari hakikuweza kuwasiliana na huduma inayohitajika.'
    probableCause = 'Intaneti imekatika, huduma ya Supabase/Edge Function haijibu, au muunganisho umeingiliwa.'
    recommendedAction = 'Kagua intaneti. Tatizo likiendelea, jaribu tena baada ya muda na tuma namba ya rejea kwa msimamizi.'
  } else if (status === 400) {
    title = 'Ombi halijakubaliwa'
    summary = 'Seva imekataa taarifa zilizotumwa kwa sababu ombi au muundo wa taarifa si sahihi.'
    probableCause = 'Sehemu inayohitajika inaweza kukosekana au thamani haikidhi masharti ya fomu.'
    recommendedAction = 'Kagua taarifa zote kwenye fomu na angalia maelezo ya kiufundi ili kuona msimbo wa kosa.'
  } else if (status === 403) {
    title = 'Ruhusa ya kufanya kitendo hiki haijapatikana'
    summary = 'Seva imezuia hatua hii kwa akaunti au ombi la sasa.'
    probableCause = 'Kiwango cha ruhusa, hali ya kikao au sera ya usalama haijaruhusu kitendo.'
    recommendedAction = 'Ingia tena. Tatizo likiendelea, msimamizi akague ruhusa za sehemu hii.'
  } else if (status === 404) {
    title = 'Sehemu au rekodi haijapatikana'
    summary = 'Seva haikupata sehemu au rekodi iliyoombwa.'
    probableCause = 'Rekodi inaweza kuwa imeondolewa, kitambulisho si sahihi, au endpoint haipo kwenye deployment.'
    recommendedAction = 'Onyesha upya ukurasa na chagua rekodi tena. Tatizo likiendelea, tuma namba ya rejea.'
  } else if (status === 409) {
    title = 'Taarifa zinakinzana na zilizopo'
    summary = 'Seva haiwezi kukamilisha hatua kwa sababu kuna mgongano na hali ya sasa ya rekodi.'
    probableCause = 'Rekodi inaweza kuwa imebadilishwa na mtumiaji mwingine au kuna taarifa inayokinzana.'
    recommendedAction = 'Onyesha upya orodha, hakiki hali ya sasa na ujaribu tena.'
  } else if (status === 429) {
    title = 'Maombi yamezidi kiwango cha sasa'
    summary = 'Huduma imeomba maombi yapunguzwe kwa muda.'
    probableCause = 'Maombi mengi yametumwa kwa muda mfupi.'
    recommendedAction = 'Subiri kidogo kisha jaribu tena mara moja.'
  } else if (status && status >= 500) {
    title = 'Huduma ya seva imepata hitilafu'
    summary = 'Seva ilipokea ombi lakini imeshindwa kulikamilisha.'
    probableCause = 'Hitilafu ya muda kwenye Edge Function, Supabase au huduma inayohusika.'
    recommendedAction = 'Usirudie mara nyingi mfululizo. Hakiki kama kitendo hakikuhifadhiwa tayari, kisha jaribu tena.'
  }

  if (severity === 'warning' && message.includes('jina kamili')) {
    title = 'Jina la mwalimu halijaingizwa'
    summary = 'Huwezi kuhifadhi fomu mpaka sehemu ya Jina Kamili ijazwe.'
    probableCause = 'Sehemu ya Jina Kamili imeachwa wazi.'
    recommendedAction = 'Andika jina kamili la mwalimu kisha ujaribu kuhifadhi tena.'
  } else if (severity === 'warning' && message.includes('si picha')) {
    title = 'Faili ulilochagua si picha'
    summary = 'Faili hili haliwezi kutumika kama picha ya mwalimu.'
    probableCause = 'Aina ya faili haijaripotiwa kama picha.'
    recommendedAction = 'Chagua faili la picha kama JPG au PNG.'
  } else if (severity === 'warning' && message.includes('2mb')) {
    title = 'Picha imezidi ukubwa unaoruhusiwa'
    summary = 'Picha ya mwalimu lazima iwe na ukubwa usiozidi 2MB.'
    probableCause = 'Faili ulilochagua ni kubwa kuliko kiwango cha juu cha 2MB.'
    recommendedAction = 'Punguza ukubwa wa picha au chagua picha ndogo kisha ujaribu tena.'
  }

  return {
    id: referenceId(),
    severity,
    module: context.module,
    action: context.action,
    title,
    summary,
    probableCause,
    recommendedAction,
    code: code || undefined,
    status,
    technicalMessage: technicalMessage || undefined,
    hint: hint || undefined,
    occurredAt: new Date().toISOString(),
  }
}
