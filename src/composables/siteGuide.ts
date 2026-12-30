import type { Language } from '@/language'

// The stable IDs also let each comparison panel link to its own explanation.
export function siteGuideTopics(language: Language) {
  const t = (en: string, bg: string) => (language === 'bg' ? bg : en)
  return [
    {
      id: 'overview',
      title: t(
        'Which sites should I call about first?',
        'За кои обекти да се обадя първо?',
      ),
      where: t('Overview', 'Преглед'),
      use: t(
        'Select up to five saved sites, even if an ad only gives a district. Mark your essential requirements and copy the unanswered questions for the broker.',
        'Изберете до пет запазени обекта за сравнение, дори ако знаете само квартала. Отбележете задължителните условия и копирайте неуточнените въпроси за брокера.',
      ),
      method: t(
        'A failed requirement gives Reject. An unconfirmed entrance, an unanswered requirement or unclear costs prompt a call. Check access if a notice overlaps your dates. Negotiate if costs or capacity fall short. Otherwise, visit during trading hours. You decide whether to change the site’s status.',
        'Неизпълнено задължително условие е основание за отказ. Ако входът, изискване или разход не е потвърден, първо се обадете. Проверете достъпа при ограничение на важна дата. Преговаряйте при недостиг на бюджет или капацитет. В останалите случаи направете оглед в работно време. Вие решавате дали да промените статуса.',
      ),
      example: t(
        'If a 76 m² listing has only 50 m² of usable space, divide €1,500 in monthly rent and fees by 50. That’s €30 per usable m². Ask for a floor plan before comparing it with a smaller shop.',
        'Ако от обявените 76 м² само 50 м² са полезна площ, при месечен наем и такси от 1 500 € плащате 30 € за полезен м². Поискайте план, преди да сравнявате с по-малък магазин.',
      ),
    },
    {
      id: 'profile',
      title: t(
        'How do I tailor the search to my business?',
        'Как да съобразя търсенето с бизнеса си?',
      ),
      where: t('Find a shop', 'Търси магазин'),
      use: t(
        'In Find a shop, open Site requirements for new saves. Pick your business type, busiest hour and rent plus fees limit. The business type suggests checks and nearby competitors. You can edit those choices.',
        'В „Търси магазин“ отворете „Изисквания при запазване на нов обект“. Изберете дейност, най-важен час и лимит за наем и такси. Според дейността предлагаме какво да проверите и кои обекти са конкуренти. Можете да промените предложенията.',
      ),
      method: t(
        'Search filters use advertised rent. Your private limit follows a newly saved site. When costs and VAT are known, the rent test subtracts the limit from monthly rent plus fees. A positive result is the amount over budget.',
        'Филтрите използват обявения наем. Личният ви лимит се пренася към новия запазен обект. Когато разходите и условията за ДДС са известни, от наема и таксите за месеца изваждаме лимита. Положителният резултат показва с колко надхвърляте бюджета.',
      ),
      example: t(
        'A €1,750 listing passes a €1,800 rent filter. If the landlord confirms €150 in fees, the total is €1,900. That is €100 over a €1,800 monthly budget.',
        'Обява за 1 750 € влиза в резултатите при филтър до 1 800 €. Ако наемодателят потвърди 150 € такси, общата сума е 1 900 €. Това е със 100 € над бюджет от 1 800 €.',
      ),
    },
    {
      id: 'rent',
      title: t(
        'How much more rent can I justify?',
        'Колко по-висок наем мога да си позволя?',
      ),
      where: t('Rent test', 'Наем'),
      use: t(
        'Select a reference site. Enter rent and mandatory fees on the same VAT basis. Use zero only for a confirmed zero charge. For unknown fees, supply a low and high estimate. Both sites need matching, known VAT terms for a difference.',
        'Изберете базов обект. Въведете наема и задължителните такси при еднакви условия за ДДС. Въведете нула само ако такса наистина няма. При неизвестни такси задайте минимум и максимум. Разлика се изчислява при известни и еднакви условия за ДДС.',
      ),
      method: t(
        'Subtract the reference’s monthly costs from the candidate’s. Include other site costs on both sides if selected. Divide a positive difference by what you keep per sale after variable costs and by trading days. For a matching offer, add the money from extra sales to the reference rent and fees, then deduct any increase in other monthly costs. We cap extra sales at your spare capacity.',
        'Извадете месечните разходи на базовия обект от тези на кандидата. Ако включите индивидуални прогнози, попълнете ги и за двата. Разделете положителната разлика на сумата, оставаща от продажба след променливите разходи, и на работните дни. За равностойна оферта добавяме приноса от допълнителните продажби в рамките на капацитета и отчитаме разликата в другите месечни разходи.',
      ),
      example: t(
        'At €5 per sale and 26 trading days, €650 extra rent requires 5 more sales a day. If you can serve only 3, those cover €390 a month. Ask for a €260 reduction or revisit the cheaper site.',
        'При 5 € на продажба и 26 работни дни за 650 € по-висок наем трябват още 5 продажби на ден. Ако можете да обслужите само 3, те покриват 390 € месечно. Поискайте намаление с 260 € или преценете отново по-евтиния обект.',
      ),
    },
    {
      id: 'break-even',
      title: t(
        'Will sales cover all my fixed costs?',
        'Ще покриват ли продажбите всички постоянни разходи?',
      ),
      where: t('Rent test', 'Наем'),
      use: t(
        'For a first site, add shared monthly costs such as salaries. Include each cost once and keep deposits and upfront work separate. Enter a target volume to see what is left for rent and fees. Check your budget separately.',
        'За първи обект добавете общите месечни разходи като заплати. Включете всеки разход веднъж. Депозитът и първоначалният ремонт остават отделно. Въведете целевия обем, за да видите какво остава за наем и такси. Проверете и бюджета си.',
      ),
      method: t(
        'Divide all monthly fixed costs by contribution per sale or booking and by trading days. For a gym, divide by monthly contribution per member only. Target volume times contribution over the month, less other fixed costs, gives the rent and fees you can cover. Test a 20% lower or higher contribution. Offices and warehouses use a cost comparison.',
        'Разделете всички постоянни месечни разходи на приноса от продажба или резервация и на работните дни. За фитнес делете само на месечния принос от член. От общия принос при целевия обем за месеца извадете другите постоянни разходи. Остатъкът е за наем и такси. Проверете и при 20% по-нисък или по-висок принос. При офиси и складове се сравняват разходите.',
      ),
      example: t(
        '€2,100 for the premises plus €1,800 in other monthly costs means €3,900 to cover. At €5 per sale for 26 days, that takes 30 sales per day. At €4 it takes 37.5 on average.',
        'При 2 100 € за помещението и 1 800 € други разходи трябва да покриете 3 900 € месечно. При 5 € на продажба и 26 дни са нужни 30 продажби дневно. При 4 € са нужни средно 37,5.',
      ),
    },
    {
      id: 'hours',
      title: t(
        'Who is open when my customers arrive?',
        'Кой работи, когато идват клиентите ми?',
      ),
      where: t('Trading hours', 'Работно време'),
      use: t(
        'Choose a business type, date and Sofia time. Compare 150 m around the door with the wider 500 m area. Mark a nearby place as a competitor, a substitute, a reason to visit the area, or both a competitor and a draw.',
        'Изберете дейност, дата и час в София. Сравнете 150 м около входа с по-широката зона от 500 м. Отбележете обект като конкурент, алтернатива, място, което привлича хора, или едновременно конкурент и притегателна точка.',
      ),
      method: t(
        'We check each OpenStreetMap point within straight-line distance against its listed hours at that minute. Missing or unclear hours stay unknown. A shared point is within range of at least two sites. A place with two roles counts once in the total. An incomplete map area gets no estimate.',
        'Проверяваме работното време за избраната минута на всеки обект от OpenStreetMap в радиуса по права линия. При липса на ясен график часът остава непотвърден. Общите обекти са в обхвата на поне две локации. Обект с две роли се брои веднъж в общия брой. При непълно покритие не даваме оценка.',
      ),
      example: t(
        'For a sample pin near Serdika, the schedules within 500 m for Wednesday 13 January 2027 show 7 of 36 cafés open at 07:45 and 29 at 13:00. Six have unclear hours at both times. Check those doors before assuming a gap in breakfast service.',
        'В радиус от 500 м около примерен маркер до Сердика по график за сряда, 13 януари 2027 г., от 36 кафенета работят 7 в 07:45 и 29 в 13:00. За 6 графикът е неясен и в двата часа. Проверете ги на място, преди да решите, че сутрин липсва предлагане.',
      ),
    },
    {
      id: 'visits',
      title: t(
        'Which entrance gets more foot traffic?',
        'Пред кой вход минават повече хора?',
      ),
      where: t('Visits & access', 'Огледи и достъп'),
      use: t(
        'Confirm each entrance in Review site. At each door, count people walking in both directions on the storefront side only. Record visibility, queue space, weather and unusual events.',
        'Потвърдете входа в „Преглед на обекта“. Бройте минувачите в двете посоки само от страната на витрината. Запишете видимостта, мястото за опашка, времето и необичайните събития.',
      ),
      method: t(
        'We put counts side by side for the same weekday, start time, duration and known weather conditions. Events and overlapping notices exclude a count from the match. Repeat the same window on another day to check whether the difference holds.',
        'Съпоставяме броенията при еднакъв ден от седмицата, начален час, продължителност и известни метеорологични условия. Изключваме периодите със събития или записани ограничения. Повторете броенето в същия интервал през друга седмица.',
      ),
      example: t(
        '47 versus 31 passersby means 16 more people passed one door during those 15 minutes. You still need to check how many enter and buy. The app does not project the count over a whole day.',
        'При 47 срещу 31 минувачи пред единия вход са минали 16 души повече за тези 15 минути. Проверете колко влизат и купуват. Приложението не преизчислява краткото броене за цял ден.',
      ),
    },
    {
      id: 'routes',
      title: t(
        'What gets in the way of reaching the door?',
        'Какво затруднява пътя до входа?',
      ),
      where: t('Visits & access', 'Огледи и достъп'),
      use: t(
        'Choose a starting point such as a metro exit or a car park within 2 km of a confirmed entrance. Look for crossings, steps, barriers and other places a customer might stop first.',
        'Изберете начална точка до 2 км от потвърдения вход, например изход на метрото или паркинг. Проверете за пресичания, стъпала, прегради и обекти, в които клиентът може да спре по пътя.',
      ),
      method: t(
        'We add up the lengths of connected mapped paths and show the straight-line distance and gaps at either end separately. Up to eight relevant places within 20 m of the route appear in travel order. Missing connections can prevent a preview.',
        'Събираме дължините на свързаните участъци от картата. Отделно показваме разстоянието по права линия и разстоянията от двата края до мрежата. До осем подходящи обекта в рамките на 20 м от маршрута се изреждат по реда на преминаване. При липсващи връзки може да няма маршрут.',
      ),
      example: t(
        'Two metro exits at Trapezitsa and Pirotska are about 155 m apart directly. The mapped path is about 203 m and includes steps. Walk it yourself to check access and timing.',
        'Изходите на метрото при „Трапезица“ и „Пиротска“ са на около 155 м по права линия. Маршрутът по картата е около 203 м и включва стъпала. Извървете го, за да проверите достъпа и времето за преминаване.',
      ),
    },
    {
      id: 'notices',
      title: t(
        'Could roadworks affect my opening?',
        'Ще попречи ли ремонт на откриването?',
      ),
      where: t('Visits & access', 'Огледи и достъп'),
      use: t(
        'Check the linked municipal and transport notices. Enter the dates, source and affected mode yourself. The app checks only notices you add. Keep pedestrian, transit, road and delivery restrictions separate.',
        'Проверете връзките към съобщенията на общината и градския транспорт. Въведете датите, източника и засегнатия вид достъп. Приложението проверява само добавените от вас съобщения. Разграничавайте ограниченията за пешеходци, градски транспорт, автомобили и доставки.',
      ),
      method: t(
        'A single shared calendar day triggers a flag. Fit-out runs from its start through opening day, or just the start day if opening is unknown. Opening week includes opening day and the next six days. Check visit, walk and follow-up dates too.',
        'Достатъчен е един общ календарен ден за предупреждение. Ремонтът на обекта обхваща периода от началото до откриването включително или само началната дата, ако откриването е неизвестно. Седмицата на откриване включва самия ден и следващите шест. Проверете и датите за огледи, обходи и последващи действия.',
      ),
      example: t(
        'Opening on 1 May means a delivery restriction on 7 May still counts. Arrange an earlier stock delivery and check separately whether customers can walk in.',
        'Ако отваряте на 1 май, ограничение за доставки на 7 май още попада в първата седмица. Планирайте зареждането по-рано и проверете отделно пешеходния достъп.',
      ),
    },
    {
      id: 'expansion',
      title: t(
        'How many more residents would a branch reach?',
        'Колко нови жители ще обхване един филиал?',
      ),
      where: t('Expansion', 'Разширяване'),
      use: t(
        'Mark your existing branches. Compare proposals with a radius of 250, 500 or 750 m. Include every branch with a known pin so residents already nearby are counted correctly.',
        'Отбележете действащите обекти. Сравнете предложенията в радиус от 250, 500 или 750 м. Включете всеки обект с известна локация, за да отчетете правилно жителите, които вече са наблизо.',
      ),
      method: t(
        'We add the estimated 2021 residents of 100 m grid cells whose centres fall inside the circles. Each cell counts once per group. Subtract residents already near any existing branch from the proposed total. Divide that shared population by the proposed total for the overlap percentage.',
        'Сумираме оценката за жителите през 2021 г. в квадратите със страна 100 м, чиито центрове попадат в кръговете. Всеки квадрат се брои веднъж за група. От жителите около предложенията изваждаме тези, които вече са близо до действащ обект. Делът на общите жители спрямо всички около предложенията дава процента на припокриване.',
      ),
      example: t(
        'Of 5,000 residents near a proposed branch, 2,000 are also near existing branches. That gives 40% overlap and 3,000 additional residents. These estimates describe where people live. Sales and customer switching need separate evidence.',
        'От 5 000 жители около предложения обект 2 000 живеят близо и до действащ обект. Припокриването е 40%, а допълнителният обхват е 3 000 жители. За оценка на продажбите и пренасочването на клиенти са нужни отделни данни.',
      ),
    },
    {
      id: 'streets',
      title: t(
        'Which similar streets are worth scouting?',
        'Кои сходни улици си струва да обходя?',
      ),
      where: t('Expansion', 'Разширяване'),
      use: t(
        'Choose a reference site. We find a sampled street section within 200 m and compare its surroundings with other sections. Look at nearby mapped ads separately from leads known only by district. A street match alone cannot confirm a vacancy.',
        'Изберете базов обект. Намираме изследван участък от улица до 200 м и сравняваме средата му с други участъци. Разглеждайте обявите с маркер наблизо отделно от тези само с квартал. Сходството между улиците не гарантира свободно помещение.',
      ),
      method: t(
        'Within 200 m we compare shops, food and drink venues, services, other destinations, transport points and residents. Each gap is the absolute difference divided by the larger count, with a minimum divisor of 3 places or 200 residents. We average the six gaps, doubling the weight of your chosen priority. Smaller gaps mean closer matches.',
        'В радиус от 200 м сравняваме магазини, заведения, услуги, други обекти, транспортни точки и жители. За всеки показател делим абсолютната разлика на по-големия брой, но най-малко на 3 обекта или 200 жители. Усредняваме шестте разлики с двойна тежест за избрания приоритет. По-малка разлика означава по-близко сходство.',
      ),
      example: t(
        '8 versus 10 food venues gives a gap of 2 ÷ 10 = 0.20. A match needs an average gap of 0.50 or less, at least 500 m from the reference, some additional residents and overlap within your limit.',
        'При 8 срещу 10 заведения разликата е 2 ÷ 10 = 0,20. Търсим средна разлика до 0,50, разстояние поне 500 м от базовия участък, допълнителни жители и припокриване в зададения лимит.',
      ),
    },
    {
      id: 'report',
      title: t(
        'What does the 500 m report tell me?',
        'Какво показва докладът за 500 м?',
      ),
      where: t('500 m report', 'Доклад за 500 м'),
      use: t(
        'Compare nearby business records, destinations, transit stops and the parking zone at each pin. Each 500 m circle is measured in a straight line. Circles can overlap. A store footprint may touch the circle even when its entrance is outside.',
        'Сравнете обектите, местата за посещение, спирките и зоната за паркиране при всеки маркер. Радиусът от 500 м се измерва по права линия. Кръговете може да се припокриват. Част от магазин може да попада в кръга, а входът да е извън него.',
      ),
      method: t(
        'We multiply the 2021 population of each 1 km census square by the fraction of that square inside the circle, then add the results. Expansion uses smaller cells, so estimates can differ. Where timetables are available, we count each surface transit trip and route once per hour across pickup stops.',
        'Умножаваме населението от 2021 г. във всеки квадрат със страна 1 км по дела от площта му в кръга и събираме резултатите. „Разширяване“ използва по-малки квадрати и оценките може да се различават. При налично разписание броим всеки курс и всяка линия на наземния транспорт веднъж за съответния час на спирките за качване.',
      ),
      example: t(
        'If a quarter of a square with 800 residents is inside the circle, it contributes 200 to the estimate. A railway could still separate those homes from your shop, so check the walking route too.',
        'Ако в кръга попада четвърт от квадрат с 800 жители, в оценката влизат 200 души. Железопътна линия може да отделя домовете им от магазина. Проверете и пешеходния маршрут.',
      ),
    },
    {
      id: 'benchmark',
      title: t(
        'Is the asking rent high for the district?',
        'Висок ли е наемът за квартала?',
      ),
      where: t('500 m report', 'Доклад за 500 м'),
      use: t(
        'Choose a linked shop rental. This comparison uses the whole district and works without a pin. It uses advertised floor area, while Overview lets you compare the usable area you verified.',
        'Изберете свързана обява за магазин под наем. Сравнението обхваща целия квартал и работи без маркер. Използва обявената площ, а в „Преглед“ можете да сравните потвърдената полезна площ.',
      ),
      method: t(
        'Divide monthly asking rent by listed square metres. We show the median, the middle rate after sorting, only with at least ten other current shop ads in the district with matching VAT terms and areas within 20% of yours. Asking prices can differ from signed leases.',
        'Разделете обявения месечен наем на обявената площ. Показваме медианата, тоест средната по ред стойност след подреждане, при поне десет други актуални обяви за магазини в квартала със същите условия за ДДС и разлика в площта до 20%. Договореният наем може да е различен.',
      ),
      example: t(
        'A 100 m² shop at €1,800 a month asks €18 per listed m². If the middle asking rate in the district is €15, the difference is €300 a month before fees. Use it to ask what the extra cost buys.',
        'При магазин от 100 м² с наем 1 800 € месечно цената е 18 € за обявен м². Ако медианата на офертите в квартала е 15 €, разликата е 300 € месечно преди таксите. Попитайте какво получавате за тази сума.',
      ),
    },
  ] as const
}
