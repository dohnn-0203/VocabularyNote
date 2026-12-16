import { sampleLibrary } from '../sample.ts'
import type { Sense } from '../model.ts'
export type { Sense } from '../model.ts'

// These pairs are tied to a specific meaning. General corpus examples stay separate.
const entries = `
english|ˈɪŋɡlɪʃ|명사|영어|I study English on the bus.|버스에서 영어를 공부해요.
train|treɪn|명사|기차, 열차|The train leaves at noon.|기차는 정오에 출발해요.
train|treɪn|동사|훈련하다, 훈련시키다|We train together twice a week.|우리는 일주일에 두 번 함께 훈련해요.|practice
kind|kaɪnd|형용사|친절한, 다정한|That's very kind of you.|정말 친절하시네요.|nice,gentle|unkind
kind|kaɪnd|명사|종류|What kind of music do you like?|어떤 종류의 음악을 좋아해요?|type,sort
bear|ber|명사|곰|We saw a bear in the woods.|숲에서 곰 한 마리를 봤어요.
bear|ber|동사|참다, 견디다|I can't bear the noise.|소음을 참을 수가 없어요.|endure
free|friː|형용사|무료인|Admission is free today.|오늘은 입장료가 무료예요.
free|friː|형용사|자유로운, 시간이 있는|Are you free this evening?|오늘 저녁에 시간 있어요?
cool|kuːl|형용사|시원한, 서늘한|A cool breeze came through the window.|창문으로 시원한 바람이 들어왔어요.|chilly|warm
cool|kuːl|형용사|멋진|That's a cool jacket.|재킷이 멋지네요.
present|ˈprezənt / prɪˈzent|명사|선물|I bought a present for my sister.|여동생에게 줄 선물을 샀어요.|gift
present|ˈprezənt|명사|현재|Let's focus on the present.|현재에 집중해요.
present||형용사|참석한, 현재의|Everyone was present at the meeting.|회의에 모두 참석했어요.||absent
present||동사|발표하다, 제시하다|We will present our ideas on Friday.|금요일에 우리 아이디어를 발표할 거예요.
change|tʃeɪndʒ|동사|바꾸다, 변하다|The leaves change color in autumn.|가을에는 나뭇잎의 색이 변해요.|alter
change||명사|변화, 변경|We noticed a change in the weather.|날씨가 달라진 걸 알아차렸어요.
change||명사|거스름돈|Here is your change.|여기 거스름돈입니다.
close|kloʊz / kloʊs|동사|닫다, 닫히다|Please close the window.|창문을 닫아 주세요.||open
close||형용사|가까운, 친한|They are close friends.|두 사람은 친한 친구예요.|near|distant
close||부사|가까이|Come close so you can see.|잘 보이게 가까이 오세요.
watch|wɑːtʃ|명사|손목시계, 시계|My watch is five minutes fast.|제 시계는 5분 빨라요.
watch||동사|보다, 지켜보다|We watched the sun rise.|우리는 해가 뜨는 모습을 지켜봤어요.
clean|kliːn|형용사|깨끗한|I need a clean towel.|깨끗한 수건이 필요해요.||dirty
clean||동사|청소하다, 닦다|I clean my desk after class.|수업이 끝나면 책상을 닦아요.
fast|fæst|형용사|빠른|We took a fast train.|우리는 빠른 기차를 탔어요.|quick|slow
fast||부사|빨리, 빠르게|How fast can you swim?|얼마나 빨리 수영할 수 있나요?
fast||명사|단식, 금식|The fast lasted a day.|단식은 하루 동안 이어졌어요.
fast||동사|단식하다, 금식하다|I need to fast before the test.|검사 전에 금식해야 해요.
match|mætʃ|명사|경기, 시합|Our next match is on Sunday.|우리의 다음 경기는 일요일이에요.|game
match||명사|성냥|The last match got wet.|마지막 성냥이 젖었어요.
match||동사|어울리다, 일치하다|These shoes match your coat.|이 신발은 코트와 잘 어울려요.
record|ˈrekərd / rɪˈkɔːrd|명사|기록, 음반|She set a new record.|그녀는 신기록을 세웠어요.
record||동사|기록하다, 녹음하다|Let's record the interview.|인터뷰를 녹음해요.
sound|saʊnd|명사|소리, 음향|I heard a strange sound.|이상한 소리가 들렸어요.
sound||동사|들리다, 소리가 나다|That sounds great.|좋은 생각 같아요.
sound||형용사|건전한, 타당한|She gave me sound advice.|그녀는 제게 타당한 조언을 했어요.
spring|sprɪŋ|명사|봄|Flowers bloom in spring.|봄에 꽃이 피어요.
spring|sprɪŋ|명사|용수철|The spring in my pen broke.|펜 안에 있는 용수철이 부러졌어요.
right|raɪt|형용사|맞는, 옳은|That's the right answer.|그게 맞는 답이에요.|correct|wrong
right|raɪt|명사|오른쪽|The library is on your right.|오른쪽에 도서관이 있어요.
thank you|θæŋk juː|표현|고맙습니다, 감사합니다|Thank you for coming.|와 주셔서 감사합니다.|thanks
apology|əˈpɑːlədʒi|명사|사과, 사죄|Please accept my apology.|제 사과를 받아 주세요.
apologize|əˈpɑːlədʒaɪz|동사|사과하다|I apologize for the delay.|늦어져서 죄송합니다.
cat|kæt|명사|고양이|My cat likes to sleep in the sun.|우리 고양이는 햇볕을 쬐며 자는 걸 좋아해요.|feline
dog|dɔːɡ|명사|개|I walk my dog every morning.|매일 아침 반려견을 산책시켜요.|canine
appreciate|əˈpriːʃieɪt|동사|감사하다, 고맙게 여기다|I really appreciate your help.|도와주셔서 정말 감사합니다.|value,recognize,understand|overlook,depreciate
appreciate|əˈpriːʃieɪt|동사|진가를 알아보다|You learn to appreciate silence in a noisy city.|시끄러운 도시에서는 고요함의 진가를 알게 돼요.
appreciate|əˈpriːʃieɪt|동사|가치가 오르다|Rare books can appreciate in value.|희귀 도서는 가치가 오를 수 있어요.
apple|ˈæpəl|명사|사과|I packed an apple for lunch.|점심으로 사과 한 개를 챙겼어요.
bank|bæŋk|명사|은행|The bank closes at four.|은행은 네 시에 문을 닫아요.|lender
bank|bæŋk|명사|강둑, 둑|We sat on the bank of the river.|우리는 강둑에 앉았어요.|shore
run|rʌn|동사|달리다, 뛰다|I run along the river every morning.|매일 아침 강을 따라 달려요.|jog,sprint|walk
run|rʌn|동사|운영하다, 관리하다|My parents run a small bakery.|부모님은 작은 빵집을 운영하세요.|manage,operate
run|rʌn|동사|실행하다|Can you run this program on your laptop?|노트북에서 이 프로그램을 실행할 수 있나요?
run|rʌn|명사|달리기|Let's go for a run.|달리러 가요.
light|laɪt|명사|빛, 불빛|Light filled the room.|방 안에 빛이 가득했어요.|glow|darkness
light|laɪt|형용사|가벼운|This bag is light enough to carry.|이 가방은 들고 다니기 좋을 만큼 가벼워요.|lightweight|heavy
light|laɪt|동사|불을 붙이다|Please light the candles.|초에 불을 붙여 주세요.
book|bʊk|명사|책|I read a book on the train.|기차에서 책을 읽었어요.|volume
book|bʊk|동사|예약하다|I'd like to book a room.|방을 예약하고 싶어요.|reserve
happy|ˈhæpi|형용사|행복한, 기쁜|I'm happy to see you again.|다시 만나서 기뻐요.|glad,joyful,pleased|sad,unhappy
sad|sæd|형용사|슬픈|The ending made me sad.|결말을 보고 슬퍼졌어요.|unhappy,sorrowful|happy,cheerful
beautiful|ˈbjuːtɪfəl|형용사|아름다운|What a beautiful view!|정말 아름다운 풍경이네요!|pretty,lovely,gorgeous|ugly
good|ɡʊd|형용사|좋은, 훌륭한|That's a good idea.|좋은 생각이에요.|great,fine|bad
bad|bæd|형용사|나쁜, 좋지 않은|The weather was bad yesterday.|어제는 날씨가 좋지 않았어요.|poor,awful|good
hello|həˈloʊ|표현|안녕하세요, 안녕|Say hello to your sister for me.|여동생에게 안부 전해 줘요.|hi,hey|goodbye
world|wɜːrld|명사|세계, 세상|I want to travel the world.|세계 여행을 하고 싶어요.|earth,globe
love|lʌv|동사|사랑하다, 무척 좋아하다|I love this song.|이 노래를 정말 좋아해요.|adore,cherish|hate
love|lʌv|명사|사랑, 애정|She has a love of music.|그녀는 음악을 사랑해요.|affection
learn|lɜːrn|동사|배우다, 익히다|I learn a new word every day.|매일 새로운 단어를 하나씩 배워요.|study,master|forget
study|ˈstʌdi|동사|공부하다, 연구하다|We study English together.|우리는 함께 영어를 공부해요.|learn,research
study|ˈstʌdi|명사|연구, 학습|The study took three years.|그 연구는 3년이 걸렸어요.
word|wɜːrd|명사|단어, 낱말|What does this word mean?|이 단어는 무슨 뜻인가요?|term
dictionary|ˈdɪkʃəneri|명사|사전|I found it in the dictionary.|사전에서 찾았어요.|lexicon
vocabulary|vəˈkæbjəleri|명사|어휘, 어휘력|Reading builds your vocabulary.|책을 읽으면 어휘력이 늘어요.|lexicon
example|ɪɡˈzæmpəl|명사|예, 사례|Can you give me an example?|예를 하나 들어 줄래요?|instance,sample
test|test|명사|시험, 검사|We have a test tomorrow.|내일 시험이 있어요.|exam,quiz
test|test|동사|시험하다, 검사하다|Let's test the microphone.|마이크를 시험해 봐요.|check
dream|driːm|명사|꿈, 희망|My dream is to become a pilot.|제 꿈은 조종사가 되는 거예요.|hope,wish
dream|driːm|동사|꿈꾸다|I often dream about the sea.|저는 바다에 관한 꿈을 자주 꿔요.
water|ˈwɔːtər|명사|물|May I have some water?|물을 좀 주시겠어요?
water||동사|물을 주다|Please water the plants this evening.|오늘 저녁에 식물에 물을 주세요.
time|taɪm|명사|시간, 때|Do you have time for coffee?|커피 마실 시간 있어요?
school|skuːl|명사|학교|We walk to school together.|우리는 함께 걸어서 학교에 가요.
work|wɜːrk|동사|일하다|I work from home on Fridays.|금요일에는 집에서 일해요.
work|wɜːrk|동사|작동하다|Does the printer work?|프린터가 작동하나요?|function
work|wɜːrk|명사|일, 업무|I have a lot of work to do.|할 일이 많아요.|job
play|pleɪ|동사|놀다, 경기하다|We play soccer after school.|방과 후에 축구를 해요.
play|pleɪ|동사|연주하다|Can you play the piano?|피아노를 칠 수 있나요?
play|pleɪ|명사|연극|We saw a play last night.|어젯밤에 연극을 봤어요.
read|riːd|동사|읽다|I read before bed every night.|매일 밤 자기 전에 책을 읽어요.
write|raɪt|동사|쓰다, 작성하다|I write in my journal every day.|저는 매일 일기를 써요.
they|ðeɪ|대명사|그들, 그 사람들|They are my friends.|그 사람들은 제 친구들이에요.
you|juː|대명사|너, 당신, 여러분|Are you ready?|준비됐나요?
go|ɡoʊ|동사|가다|Let's go home.|집에 가요.|leave|come
get|ɡet|동사|얻다, 받다|Did you get my message?|제 메시지 받았어요?|receive,obtain
get|ɡet|동사|~하게 되다|It will get cold tonight.|오늘 밤에는 추워질 거예요.|become
take|teɪk|동사|가지고 가다|Take an umbrella with you.|우산을 가지고 가요.|carry|bring
take|teɪk|동사|시간이 걸리다|How long does it take?|얼마나 걸리나요?
make|meɪk|동사|만들다|Can we make a cake together?|같이 케이크를 만들까요?|create,build
set|set|동사|놓다, 두다|Set the glass on the table.|잔을 탁자 위에 놓으세요.|place,put
set|set|동사|설정하다, 정하다|I set my alarm for six.|알람을 여섯 시로 맞췄어요.
set|set|명사|한 벌, 세트|I bought a set of bowls.|그릇 한 세트를 샀어요.
look up|lʊk ʌp|표현|찾아보다|Let's look up the word.|그 단어를 찾아봐요.|search
ice cream|ˈaɪs kriːm|명사|아이스크림|I love vanilla ice cream.|저는 바닐라 아이스크림을 좋아해요.
abandon|əˈbændən|동사|버리다, 포기하다|We had to abandon our plan.|계획을 포기해야 했어요.|leave,give up|keep
serendipity|ˌserənˈdɪpəti|명사|뜻밖의 행운, 우연한 발견|Meeting you here was pure serendipity.|여기서 널 만난 건 정말 뜻밖의 행운이었어.|luck,fortune|misfortune
`
export type Entry = { phonetic: string, senses: Sense[], synonyms: string[], antonyms: string[] }
export const curated = new Map<string, Entry>()
for (const row of entries.trim().split('\n')) {
  const [term, phonetic, part, meaning, example, translation, syn, ant] = row.split('|')
  const entry: Entry = curated.get(term) ?? { phonetic, senses: [], synonyms: [], antonyms: [] }
  entry.senses.push({ part, meaning, example, translation })
  if (syn) entry.synonyms.push(...syn.split(','))
  if (ant) entry.antonyms.push(...ant.split(','))
  curated.set(term, entry)
}
for (const {term, phonetic, part, meaning, example, translation} of sampleLibrary().words) {
  if (!curated.has(term)) curated.set(term, {
    phonetic, senses: [{part, meaning, example, translation}], synonyms: [], antonyms: [],
  })
}
