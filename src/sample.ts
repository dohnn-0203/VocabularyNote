import type { Library, Word } from './model.ts'

const everyday = `
serendipity|ˌserənˈdɪpəti|명사|뜻밖의 행운, 우연한 발견|Meeting you here was pure serendipity.|여기서 널 만난 건 정말 뜻밖의 행운이었어.
appreciate|əˈpriːʃieɪt|동사|감사하다, 진가를 알아보다|I really appreciate your help.|도와줘서 정말 고마워.
genuine|ˈdʒenjuɪn|형용사|진심 어린, 진짜의|She gave me a genuine smile.|그녀는 내게 진심 어린 미소를 지었어.
eventually|ɪˈventʃuəli|부사|결국, 마침내|Everything will work out eventually.|결국엔 다 잘될 거야.
hesitate|ˈhezɪteɪt|동사|망설이다, 주저하다|Don't hesitate to ask me anything.|뭐든 주저하지 말고 물어봐.
cozy|ˈkoʊzi|형용사|아늑한, 포근한|This café feels so cozy.|이 카페는 참 아늑해.
opportunity|ˌɑːpərˈtuːnəti|명사|기회|I couldn't miss this opportunity.|이 기회를 놓칠 순 없었어.
encourage|ɪnˈkɜːrɪdʒ|동사|격려하다, 용기를 주다|My friends always encourage me.|친구들은 늘 나를 격려해 줘.
absolutely|ˈæbsəluːtli|부사|전적으로, 틀림없이|You're absolutely right.|네 말이 정말 맞아.
reliable|rɪˈlaɪəbl|형용사|믿을 수 있는|We need a reliable car.|우리는 믿고 탈 수 있는 차가 필요해.
grab|ɡræb|동사|붙잡다, 간단히 먹다|Let's grab a bite after class.|수업 끝나고 간단히 뭐 좀 먹자.
remind|rɪˈmaɪnd|동사|상기시키다, 생각나게 하다|Please remind me to call Mom.|엄마께 전화하라고 나한테 좀 알려 줘.
actually|ˈæktʃuəli|부사|사실은, 실제로|I actually liked the movie.|난 사실 그 영화가 좋았어.
neighbor|ˈneɪbər|명사|이웃|Our new neighbor has a puppy.|새로 온 이웃은 강아지를 키워.
unexpected|ˌʌnɪkˈspektɪd|형용사|예상치 못한|We had an unexpected guest.|뜻밖의 손님이 찾아왔어.
afford|əˈfɔːrd|동사|여유가 되다|I can't afford a new phone yet.|아직 새 휴대폰을 살 여유가 없어.
instead|ɪnˈsted|부사|대신에|Let's walk instead.|대신 걸어가자.
prefer|prɪˈfɜːr|동사|더 좋아하다|I prefer tea to coffee.|나는 커피보다 차를 더 좋아해.
hang out|hæŋ aʊt|표현|어울려 시간을 보내다|Do you want to hang out tonight?|오늘 저녁에 같이 놀래?
comfortable|ˈkʌmftəbl|형용사|편안한|Are these shoes comfortable?|이 신발 편해?
probably|ˈprɑːbəbli|부사|아마도|It will probably rain tomorrow.|내일은 아마 비가 올 거야.
curious|ˈkjʊriəs|형용사|궁금한, 호기심이 많은|I'm curious about your new job.|네 새 직장이 궁금해.
promise|ˈprɑːmɪs|명사|약속|I'll keep my promise.|약속은 꼭 지킬게.
borrow|ˈbɑːroʊ|동사|빌리다|Can I borrow your charger?|충전기 좀 빌려줄래?
habit|ˈhæbɪt|명사|습관|Reading before bed is a good habit.|자기 전에 책을 읽는 건 좋은 습관이야.
suppose|səˈpoʊz|동사|생각하다, 추측하다|I suppose we could try again.|다시 시도해 볼 수도 있겠네.
recently|ˈriːsntli|부사|최근에|Have you seen him recently?|최근에 그를 봤어?
patient|ˈpeɪʃnt|형용사|참을성 있는|Thank you for being patient.|참고 기다려 줘서 고마워.
catch up|kætʃ ʌp|표현|밀린 이야기를 나누다, 따라잡다|Let's catch up over lunch.|점심 먹으며 밀린 얘기 좀 하자.
allow|əˈlaʊ|동사|허락하다|Do they allow pets here?|여기는 반려동물도 들어올 수 있어?
lately|ˈleɪtli|부사|요즘, 최근에|How have you been lately?|요즘 어떻게 지냈어?
decide|dɪˈsaɪd|동사|결정하다|We need to decide by Friday.|금요일까지 결정해야 해.
relief|rɪˈliːf|명사|안도, 안심|What a relief!|정말 다행이다!
guess|ɡes|동사|추측하다, 짐작하다|Can you guess my age?|내 나이를 맞혀 볼래?
familiar|fəˈmɪliər|형용사|익숙한, 낯익은|Your voice sounds familiar.|네 목소리가 귀에 익어.
imagine|ɪˈmædʒɪn|동사|상상하다|Just imagine the view from up there.|저 위에서 보일 풍경을 상상해 봐.
mind|maɪnd|동사|꺼리다, 싫어하다|Do you mind if I sit here?|여기 앉아도 괜찮을까요?
plenty|ˈplenti|명사|충분한 양|We have plenty of time.|시간은 충분해.
improve|ɪmˈpruːv|동사|나아지다, 향상시키다|I want to improve my English.|영어 실력을 키우고 싶어.
obvious|ˈɑːbviəs|형용사|분명한, 뻔한|The answer seems obvious now.|이제 보니 답이 분명하네.`

const toeic = `
accommodate|əˈkɑːmədeɪt|동사|수용하다|This hall can accommodate 200 guests.|이 홀은 손님 200명을 수용할 수 있습니다.
eligible|ˈelɪdʒəbl|형용사|자격이 있는|All members are eligible for a discount.|모든 회원이 할인받을 수 있습니다.
invoice|ˈɪnvɔɪs|명사|청구서, 송장|Please send us the invoice.|청구서를 보내 주세요.
mandatory|ˈmændətɔːri|형용사|의무적인|Attendance is mandatory.|참석은 의무입니다.
purchase|ˈpɜːrtʃəs|동사|구매하다|You can purchase tickets online.|온라인에서 표를 구매할 수 있습니다.
annual|ˈænjuəl|형용사|매년의, 연례의|The annual report is ready.|연례 보고서가 준비됐습니다.
submit|səbˈmɪt|동사|제출하다|Please submit the form by noon.|정오까지 양식을 제출하세요.
recommend|ˌrekəˈmend|동사|추천하다|Which course would you recommend?|어떤 과정을 추천하시겠어요?
vacancy|ˈveɪkənsi|명사|공석, 빈방|We have a vacancy in sales.|영업부에 빈자리가 있습니다.
efficient|ɪˈfɪʃnt|형용사|효율적인|This is a more efficient method.|이 방법이 더 효율적입니다.
inspect|ɪnˈspekt|동사|점검하다|We inspect the equipment daily.|매일 장비를 점검합니다.
refund|ˈriːfʌnd|명사|환불, 환불금|I'd like a full refund.|전액 환불을 원합니다.
reimburse|ˌriːɪmˈbɜːrs|동사|비용을 변제하다|We will reimburse your travel expenses.|출장비를 지급해 드리겠습니다.
applicant|ˈæplɪkənt|명사|지원자|The applicant speaks fluent English.|지원자는 영어를 유창하게 구사합니다.
temporary|ˈtempəreri|형용사|일시적인, 임시의|This is a temporary solution.|이는 임시 해결책입니다.
policy|ˈpɑːləsi|명사|정책, 방침|Please read our return policy.|반품 규정을 읽어 주세요.
prior|ˈpraɪər|형용사|이전의, 사전의|No prior experience is necessary.|사전 경험은 필요 없습니다.
promptly|ˈprɑːmptli|부사|신속하게|We will reply promptly.|신속하게 답변드리겠습니다.
extend|ɪkˈstend|동사|연장하다|Could we extend the deadline?|마감일을 연장할 수 있을까요?
accessible|əkˈsesəbl|형용사|접근 가능한|The library is accessible by bus.|도서관은 버스로 갈 수 있습니다.`

const business = `
agenda|əˈdʒendə|명사|회의 안건|What's on the agenda today?|오늘 회의 안건은 무엇인가요?
negotiate|nɪˈɡoʊʃieɪt|동사|협상하다|We need to negotiate the price.|가격을 협상해야 합니다.
budget|ˈbʌdʒɪt|명사|예산|The project is within budget.|사업비가 예산 범위 안에 있습니다.
proposal|prəˈpoʊzl|명사|제안서|I'll review your proposal.|제안서를 검토하겠습니다.
confirm|kənˈfɜːrm|동사|확인하다, 확정하다|Can you confirm the date?|날짜를 확인해 주실 수 있나요?
revenue|ˈrevənuː|명사|수익, 매출|Our revenue doubled last year.|지난해 매출이 두 배가 됐습니다.
colleague|ˈkɑːliːɡ|명사|직장 동료|A colleague sent me the file.|동료가 파일을 보내줬습니다.
launch|lɔːntʃ|동사|출시하다|We plan to launch a new app.|새 앱을 출시할 계획입니다.
deadline|ˈdedlaɪn|명사|마감 기한|Can we meet the deadline?|기한을 지킬 수 있을까요?
strategy|ˈstrætədʒi|명사|전략|Let's discuss our strategy.|전략을 논의합시다.
collaborate|kəˈlæbəreɪt|동사|협업하다|Our teams often collaborate.|우리 팀들은 자주 협업합니다.
feedback|ˈfiːdbæk|명사|의견, 피드백|I'd love your feedback.|의견을 듣고 싶습니다.
reschedule|ˌriːˈskedʒuːl|동사|일정을 변경하다|Can we reschedule the meeting?|회의 일정을 바꿀 수 있을까요?
priority|praɪˈɔːrəti|명사|우선순위|Quality is our top priority.|품질이 최우선입니다.
estimate|ˈestɪmət|명사|견적, 추정치|Could you send a cost estimate?|비용 견적을 보내 주시겠어요?`

const travel = `
itinerary|aɪˈtɪnəreri|명사|여행 일정표|I'll share my itinerary with you.|여행 일정표를 공유할게요.
reservation|ˌrezərˈveɪʃn|명사|예약|I have a reservation under Kim.|김이라는 이름으로 예약했어요.
luggage|ˈlʌɡɪdʒ|명사|여행용 짐|Where can I leave my luggage?|짐을 어디에 맡길 수 있나요?
destination|ˌdestɪˈneɪʃn|명사|목적지|What's your final destination?|최종 목적지가 어디인가요?
departure|dɪˈpɑːrtʃər|명사|출발|The departure gate has changed.|출발 게이트가 바뀌었어요.
transfer|trænsˈfɜːr|동사|갈아타다|Where should I transfer?|어디에서 갈아타야 하나요?
aisle|aɪl|명사|통로|May I have an aisle seat?|통로 쪽 좌석으로 주시겠어요?
currency|ˈkɜːrənsi|명사|통화, 화폐|Can I exchange currency here?|여기서 환전할 수 있나요?
souvenir|ˌsuːvəˈnɪr|명사|기념품|I bought a small souvenir.|작은 기념품을 샀어요.
landmark|ˈlændmɑːrk|명사|주요 명소, 랜드마크|This tower is a local landmark.|이 탑은 지역 명소예요.
delayed|dɪˈleɪd|형용사|지연된|Our flight is delayed.|비행기가 지연됐어요.
round trip|raʊnd trɪp|명사|왕복 여행|How much is a round trip?|왕복 요금이 얼마인가요?
boarding pass|ˈbɔːrdɪŋ pæs|명사|탑승권|Here is my boarding pass.|여기 탑승권이 있습니다.
sightseeing|ˈsaɪtsiːɪŋ|명사|관광|Let's go sightseeing tomorrow.|내일 관광하러 가요.
check in|tʃek ɪn|표현|체크인하다|Can I check in early?|일찍 체크인해도 될까요?`

const phrases = `
count on|kaʊnt ɑːn|표현|믿고 의지하다|You can count on me.|날 믿어도 돼.
figure out|ˈfɪɡjər aʊt|표현|알아내다, 이해하다|We'll figure out a way.|방법을 찾아낼 거야.
give up|ɡɪv ʌp|표현|포기하다|Don't give up now.|지금 포기하지 마.
take care|teɪk ker|표현|잘 지내다, 몸조심하다|Take care on your way home.|집에 갈 때 조심해.
no wonder|noʊ ˈwʌndər|표현|어쩐지, 당연하다|No wonder you're tired.|네가 피곤할 만하네.
let down|let daʊn|표현|실망시키다|I never let down a friend.|난 친구를 절대 실망시키지 않아.
on purpose|ɑːn ˈpɜːrpəs|표현|일부러, 고의로|I didn't do it on purpose.|일부러 한 게 아니야.
get along|ɡet əˈlɔːŋ|표현|사이좋게 지내다|We get along well.|우린 사이가 좋아.
hold on|hoʊld ɑːn|표현|잠시 기다리다|Hold on a second.|잠깐만 기다려.
come true|kʌm truː|표현|이루어지다|Dreams can come true.|꿈은 이루어질 수 있어.`

export function sampleLibrary(): Library {
  const books = ['일상 영어 회화', '토익 필수 단어', '비즈니스 영어', '여행 영어', '영화 속 표현'].map((name, i) => ({
    id: 'book-' + i, name, color: i, sample: true,
  }))
  const words = [everyday, toeic, business, travel, phrases].flatMap((text, b) =>
    text.trim().split('\n').map((line, i): Word => {
      const [term, phonetic, part, meaning, example, translation] = line.split('|')
      return { id: 'example-' + b + '-' + i, bookId: books[b].id, term, phonetic, part,
        meaning, example, translation, sample: true, known: [1, 3, 6, 9].includes(i % 10),
        starred: b === 0 ? [0, 3, 8, 12, 25, 31].includes(i) : [1, 7].includes(i), wrong: false }
    }))
  return { version: 1, books, words, days: {}, goal: 20, name: '학습자', speed: 1 }
}
