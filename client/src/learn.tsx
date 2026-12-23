import type { ComponentChildren, JSX } from 'preact';
import { signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { tr } from './i18n';
import { sfx } from './audio';
import { saveSettings, settings } from './store';
import { localTable, startPractice } from './practice';
import { Avatar, Btn, CardSvg } from './ui/bits';
import { LangPick } from './ui/caller';
import { Icon } from './ui/icons';
import { K, SuitIc, nameOf, ka, ne } from './boards/say';
import { cardPic, rangCell } from './three/deck';
import { LUDO } from './three/ludoart';
import { gameInfo } from '../../shared/src/games';
import type { GameId, GameOpts } from '../../shared/src/games/types';
import type { TableView } from '../../shared/src/protocol';

/**
 * The guided first game. Three pictures say what the game is about, then a real game against
 * computer players starts, without a clock. The teacher stops the table the first time something
 * new happens and says what it means. It can be skipped at any moment and opened again from the
 * table choice, the table menu and the rules page.
 */
interface Slide { pic: JSX.Element; title: string; text: ComponentChildren }
interface Tip { id: string; when: (t: TableView, prev: TableView | null) => boolean; text: (t: TableView) => ComponentChildren; at?: 'table' }
interface Lesson { opts: Partial<GameOpts>; slides: () => Slide[]; tips: Tip[]; /** one whole round has been seen */ done: (t: TableView) => boolean }

const c = (r: number, s: number) => s * 13 + r - 2;
/** cards side by side, with a flag on the winning one */
const Pic = ({ cards, win, tag, note }: { cards: (number | null)[]; win?: number[]; tag?: string; note?: (string | null)[] }) => (
  <div class="ls-cards">{cards.map((x, i) => <span class={(win?.includes(i) ? 'win' : win ? 'lose' : '')}>{win?.[0] === i && tag && <em>{tag}</em>}<CardSvg card={x ?? undefined} />{note?.[i] && <small>{note[i]}</small>}</span>)}</div>
);
const RPic = ({ ids, win, note }: { ids: number[]; win?: number[]; note?: (string | null)[] }) => <div class="ls-cards">{ids.map((x, i) => <span class={win ? (win.includes(i) ? 'win' : 'lose') : ''}><img class="card" src={cardPic('rang', rangCell(x))} alt="" />{note?.[i] && <small>{note[i]}</small>}</span>)}</div>;
const Dice = ({ n }: { n: number }) => <span class="d6 big">{Array.from({ length: 9 }, (_, i) => <i class={([[4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]][n - 1] ?? []).includes(i) ? 'on' : ''} />)}</span>;
const Tok = ({ s }: { s: number }) => <svg class="ls-tok" viewBox="0 0 60 84"><ellipse cx="30" cy="74" rx="24" ry="8" fill={LUDO[s].d} /><path d="M10 72c2-22 12-26 13-40h14c1 14 11 18 13 40z" fill={LUDO[s].c} /><circle cx="30" cy="20" r="15" fill={LUDO[s].c} /><circle cx="25" cy="15" r="5" fill={LUDO[s].l} opacity=".8" /></svg>;
const myTurn = (t: TableView) => t.started && !t.over && t.turn === t.you;

const LESSONS: Partial<Record<GameId, Lesson>> = {
  callbreak: {
    opts: { rounds: 1 },
    slides: () => [
      { pic: <Pic cards={[c(9, 1), c(13, 1), c(4, 1), c(11, 1)]} win={[1]} tag={tr('Wins', 'Jeeta')} />, title: tr('The biggest card takes all four', 'Sabse bada patta chaaron le jaata hai'), text: tr('Everyone plays one card of the same suit. The biggest one wins them all. That is one trick.', 'Sab ek hi rang ka ek patta daalte hain. Sabse bada wala chaaron jeet leta hai. Isko ek haath kehte hain.') },
      { pic: <Pic cards={[c(13, 1), c(14, 1), c(2, 0), c(6, 1)]} win={[2]} tag={tr('Cuts', 'Kaata')} />, title: tr('Spades cut everything', 'Hukum sabko kaat-ta hai'), text: tr(<>If you have no card of that suit, play a spade <SuitIc s={0} />. Even the smallest spade beats an Ace of another suit.</>, <>Woh rang tumhare paas nahi hai toh Hukum <SuitIc s={0} /> khelo. Sabse chhota Hukum bhi doosre rang ke A ko hara deta hai.</>) },
      { pic: <div class="ls-sum"><span><small>{tr('You say', 'Bola')}</small>3</span><Icon name="next" /><span><small>{tr('You win', 'Jeeta')}</small>4</span><Icon name="next" /><span class="good"><small>{tr('Points', 'Point')}</small>+3.1</span></div>, title: tr('Say first, then win', 'Pehle bolo, phir jeeto'), text: tr('Before the round you say how many tricks you will win. Reach it and you score. Miss it and you lose as many.', 'Round se pehle bolna hai ki kitne haath jeetoge. Utne mil gaye toh point, kam pade toh utne hi minus.') },
    ],
    tips: [
      { id: 'bid', at: 'table', when: (t) => myTurn(t) && t.g.phase === 'bidding', text: () => tr('Look at your cards. Ace, King and spades usually win. The glowing number is a safe choice for you.', 'Apne patte dekho. A, K aur Hukum aksar haath jeetate hain. Jo number chamak raha hai woh tumhare liye theek rahega.') },
      { id: 'play', at: 'table', when: (t) => myTurn(t) && t.g.phase === 'playing', text: () => tr('Your turn. Bright cards may be played, dull ones may not. The green one is my advice. Tap a card to lift it, tap again to play it.', 'Tumhari baari. Jo patte saaf dikh rahe hain woh chal sakte hain, dhundhle nahi. Hara chamakta patta meri salah hai. Ek baar chhuo toh uthega, dobara chhuo toh chalega.') },
      { id: 'win', when: (t) => t.ev.k === 'play' && typeof t.ev.trickWinner === 'number', text: (t) => { const w = Number(t.ev.trickWinner); return tr(<>This trick goes to <b>{nameOf(t, w)}</b>. The board at the top always tells you who won and why, and the number under the name goes up.</>, <>Yeh haath <b>{ka(t, w)}</b> hua. Upar wali patti har baar batati hai ki kaun jeeta aur kyun, aur naam ke neeche ginti badhti hai.</>); } },
      { id: 'cut', when: (t) => t.ev.k === 'play' && t.g.trick.length > 1 && Math.floor(Number(t.ev.card) / 13) === 0 && Math.floor(t.g.trick[0].card / 13) !== 0, text: (t) => tr(<><b>{nameOf(t, Number(t.ev.seat))}</b> had no card of that suit and cut with <K c={Number(t.ev.card)} />. Now only a bigger spade can win.</>, <><b>{ka(t, Number(t.ev.seat), 'ke')}</b> paas woh rang nahi tha, isliye <K c={Number(t.ev.card)} /> se kaata. Ab sirf isse bada Hukum jeet sakta hai.</>) },
      { id: 'made', when: (t) => t.g.bids[t.you] !== null && t.g.phase === 'playing' && t.g.won[t.you] === t.g.bids[t.you] && t.ev.k === 'trick', text: () => tr('Your bid is done! Every trick from here gives 0.1 more.', 'Tumhari bid poori ho gayi! Ab har haath ka 0.1 extra.') },
    ],
    done: (t) => !!t.rest?.gate && t.g.history.length > 0,
  },
  twentynine: {
    opts: {},
    slides: () => [
      { pic: <Pic cards={[c(11, 1), c(9, 1), c(14, 1), c(10, 1)]} note={['3', '2', '1', '1']} />, title: tr('Four cards carry the points', 'Point sirf in chaar patton mein'), text: tr('Jack 3, 9 two, Ace and 10 one each. This is also the order: the Jack is the highest, then 9, Ace, 10, King, Queen, 8, 7.', 'J ke 3, 9 ke 2, A aur 10 ka ek ek. Bada bhi isi kram mein: J sabse bada, phir 9, A, 10, K, Q, 8, 7.') },
      { pic: <div class="ls-sum"><span class="good"><small>{tr('Your team', 'Tumhari team')}</small>18</span><span><small>{tr('You said', 'Bola tha')}</small>17</span><Icon name="next" /><span class="good"><small>Game</small>+1</span></div>, title: tr('You and the player opposite are a team', 'Tum aur saamne wala ek team ho'), text: tr('The teams bid how many points they will take, from 16 to 28. Take that many and you get 1 game point. Six game points win the match.', 'Teams boli lagati hain ki kitne point lengi, 16 se 28 tak. Utne le liye toh 1 game point. 6 game point pe match jeeta.') },
      { pic: <Pic cards={[c(11, 3), null, c(7, 2)]} win={[2]} tag="Trump" />, title: tr('One suit is the secret trump', 'Ek color chhupa trump hota hai'), text: tr('The highest bidder picks it in secret. When someone has no card of the suit they may ask for it. From then on a trump beats every other suit.', 'Sabse badi boli wala chupke se chunta hai. Jiske paas pehle patte ka rang nahi, woh trump khulwa sakta hai. Uske baad trump har rang ko kaat-ta hai.') },
    ],
    tips: [
      { id: 'bid', at: 'table', when: (t) => myTurn(t) && t.g.phase === 'bidding', text: () => tr('You see only 4 cards now. With two or more of J and 9 in one suit, bid. If not, pass.', 'Abhi sirf 4 patte dikhte hain. Ek hi color mein J aur 9 jaise do bade ho toh boli lagao, nahi toh pass karo.') },
      { id: 'trump', at: 'table', when: (t) => myTurn(t) && t.g.phase === 'trump', text: () => tr('You won the bid, so you choose the trump. Take the suit where you have the most and the biggest cards.', 'Boli tumhari hai, isliye trump tum chunoge. Jis color ke sabse zyada aur bade patte hain, wahi lo.') },
      { id: 'hidden', when: (t) => t.ev.k === 'trump' && !t.ev.voided && t.ev.seat !== t.you, text: (t) => tr(<><b>{nameOf(t, Number(t.ev.seat))}</b> chose a trump in secret. It is the card lying face down beside them. It opens when someone asks for it.</>, <><b>{ne(t, Number(t.ev.seat))}</b> chupke se trump chuna. Unke paas ulta pada patta wahi hai. Jab koi maangega tab khulega.</>) },
      { id: 'play', at: 'table', when: (t) => myTurn(t) && t.g.phase === 'playing', text: () => tr('Play the suit of the first card if you have it. If your partner is winning, give them your points.', 'Pehle patte ka rang ho toh wahi do. Partner jeet raha ho toh apne point wale patte usi ko do.') },
      { id: 'reveal', at: 'table', when: (t) => myTurn(t) && t.g.can?.reveal, text: () => tr('You have none of this suit. You may ask for trump: it opens for everyone, and if you hold one you must play it.', 'Tumhare paas yeh rang nahi hai. Trump khulwa sakte ho: sabko dikhega, aur tumhare paas trump hai toh wahi khelna hoga.') },
      { id: 'win', when: (t) => t.ev.k === 'play' && typeof t.ev.trickWinner === 'number', text: () => tr('The points of these cards go to the winner\'s team. The score board shows how many each team has and how many it needs.', 'In patton ke point jeetne wale ki team ko gaye. Score board pe dikhta hai kis team ke kitne hue aur kitne chahiye.') },
    ],
    done: (t) => !!t.rest?.gate && t.g.history.length > 0,
  },
  teenpatti: {
    opts: { rounds: 3 },
    slides: () => [
      { pic: <div class="ls-vs"><Pic cards={[c(13, 0), c(13, 1), c(5, 2)]} win={[0, 1, 2]} tag={tr('Pair wins', 'Jodi jeeti')} /><Pic cards={[c(14, 1), c(12, 3), c(7, 0)]} /></div>, title: tr('The best three cards win the pot', 'Sabse acche teen patte pot le jaate hain'), text: tr('Three alike is the best, then three in a row, then one suit, then a pair. With nothing, the biggest card counts.', 'Teen ek jaise sabse upar, phir teen lagataar, phir ek hi color, phir jodi. Kuch nahi bana toh sabse bada patta ginta hai.') },
      { pic: <Pic cards={[null, null, null]} />, title: tr('You may play without looking', 'Bina dekhe bhi khel sakte ho'), text: tr('Blind costs half. Once you look at your cards, every bet costs double.', 'Bina dekhe aadha lagta hai. Ek baar patte dekh liye toh har baar double lagega.') },
      { pic: <div class="ls-sum"><span><small>Chaal</small>{tr('stay', 'khelo')}</span><span><small>{tr('Raise', 'Badhao')}</small>×2</span><span class="bad"><small>Pack</small>{tr('leave', 'chhodo')}</span></div>, title: tr('Stay, raise or leave', 'Khelo, badhao ya chhodo'), text: tr('Everybody leaves and you win, even with bad cards. When only two are left, one can pay for a show and both hands open.', 'Sab chhod dein toh tum jeete, patte chahe kaise bhi hon. Do hi bachein toh koi show maang sakta hai aur dono ke patte khulte hain.') },
    ],
    tips: [
      { id: 'turn', at: 'table', when: (t) => myTurn(t) && t.g.phase === 'betting' && !t.g.cards, text: () => tr('Your turn. Press See cards to look at yours. It is free, but betting then costs double.', 'Tumhari baari. Patte dekho dabao. Dekhna free hai, par uske baad chaal double lagegi.') },
      { id: 'seen', at: 'table', when: (t) => myTurn(t) && !!t.g.cards, text: () => tr('The line by the buttons says what you have and how many hands it beats. The button at the top shows which hand is bigger, with pictures.', 'Button ke paas likha hai tumhare paas kya bana aur woh kitne haathon se bada hai. Upar wala button dikhata hai kaun sa haath kisse bada.') },
      { id: 'pack', when: (t) => t.ev.k === 'pack' && t.g.phase === 'betting', text: (t) => tr(<><b>{nameOf(t, Number(t.ev.seat))}</b> gave up. The chips they put in stay in the pot.</>, <><b>{ne(t, Number(t.ev.seat))}</b> chhod diya. Jo chips daale the woh pot mein hi rahenge.</>) },
      { id: 'raise', when: (t) => t.ev.k === 'raise', text: () => tr('After a raise everyone has to pay the new, higher amount to stay in.', 'Badhane ke baad sabko nayi, zyada raqam deni hogi.') },
    ],
    done: (t) => !!t.rest?.gate && t.g.phase === 'handEnd',
  },
  poker: {
    opts: { rounds: 3 },
    slides: () => [
      { pic: <div class="ls-pk"><Pic cards={[c(13, 1), c(13, 0)]} /><Pic cards={[c(4, 2), c(13, 3), c(9, 1), c(9, 2), c(2, 0)]} /></div>, title: tr('2 cards of your own, 5 for everyone', '2 patte tumhare, 5 sabke'), text: tr('The best five of these seven are your hand. Here: three Kings and two 9s.', 'In saat mein se sabse acche paanch tumhara haath hain. Yahan: teen K aur do 9.') },
      { pic: <div class="ls-sum"><span><small>Check</small>0</span><span><small>Call</small>=</span><span><small>{tr('Raise', 'Badhao')}</small>+</span><span class="bad"><small>Fold</small>✕</span></div>, title: tr('Four things you can do', 'Tum chaar cheezein kar sakte ho'), text: tr('Check: stay for free. Call: pay the same as the others. Raise: pay more. Fold: give up the hand.', 'Check: bina kuch diye raho. Call: jitna doosre ne diya utna do. Badhao: zyada do. Fold: chhod do.') },
      { pic: <div class="ls-sum"><span><small>Flop</small>3</span><Icon name="next" /><span><small>Turn</small>1</span><Icon name="next" /><span><small>River</small>1</span><Icon name="next" /><span class="good"><small>Showdown</small>★</span></div>, title: tr('The shared cards open step by step', 'Saanjhe patte dheere dheere khulte hain'), text: tr('After each step everyone may bet again. At the end the best hand takes the pot. If all others fold, you win at once.', 'Har baar ke baad phir chips lag sakte hain. Aakhir mein sabse accha haath pot leta hai. Sab chhod dein toh tum turant jeete.') },
    ],
    tips: [
      { id: 'turn', at: 'table', when: (t) => myTurn(t) && t.g.phase === 'betting', text: () => tr('Your turn. The buttons show what each choice costs. A pair or two high cards is a good start; small mixed cards are better folded.', 'Tumhari baari. Har button pe likha hai kitna lagega. Jodi ya do bade patte acchi shuruaat hai; chhote alag alag patte ho toh chhod dena behtar.') },
      { id: 'flop', when: (t) => t.ev.k === 'board' && t.ev.street === 'flop', text: () => tr('These three cards belong to everyone. Look at what you have now with them: it is written by the buttons.', 'Yeh teen patte sabke hain. Inke saath ab tumhare paas kya bana, woh button ke paas likha hai.') },
      { id: 'raise', when: (t) => (t.ev.k === 'raise' || t.ev.k === 'bet') && t.ev.seat !== t.you, text: (t) => tr(<><b>{nameOf(t, Number(t.ev.seat))}</b> put in more. To stay in, everyone must pay the same.</>, <><b>{ne(t, Number(t.ev.seat))}</b> zyada lagaya. Khel mein rehna hai toh sabko utna hi dena hoga.</>) },
      { id: 'fold', when: (t) => t.ev.k === 'fold' && t.g.phase === 'betting', text: (t) => tr(<><b>{nameOf(t, Number(t.ev.seat))}</b> folded and is out of this hand only.</>, <><b>{ne(t, Number(t.ev.seat))}</b> chhod diya, sirf is hand se bahar.</>) },
    ],
    done: (t) => !!t.rest?.gate && (t.g.phase === 'handEnd' || t.g.phase === 'over'),
  },
  rummy: {
    opts: {},
    slides: () => [
      { pic: <div class="ls-grp"><Pic cards={[c(5, 1), c(6, 1), c(7, 1)]} /><Pic cards={[c(8, 0), c(8, 1), c(8, 2)]} /></div>, title: tr('Put your 13 cards into groups', 'Apne 13 patton ke group banao'), text: tr('A sequence: cards in a row of one suit. A set: the same number in different suits. Three cards or more in each.', 'Sequence: ek color ke patte lagataar. Set: ek hi number, alag alag color. Har group mein teen ya zyada patte.') },
      { pic: <div class="ls-sum"><span><small>1</small>{tr('take', 'uthao')}</span><Icon name="next" /><span><small>2</small>{tr('throw', 'phenko')}</span></div>, title: tr('Take one, throw one', 'Ek uthao, ek phenko'), text: tr('On your turn take a card from the closed deck or the open pile, then throw one you do not need.', 'Apni baari pe band gaddi ya khule dher se ek patta uthao, phir jo kaam ka nahi woh phenko.') },
      { pic: <div class="ls-grp"><Pic cards={[c(3, 0), c(4, 0), c(5, 0)]} win={[0, 1, 2]} tag="Pure" /><Pic cards={[c(9, 3), c(10, 3), 52]} /></div>, title: tr('One sequence must be pure', 'Ek sequence bina joker ka zaroori'), text: tr('You need two sequences, and one of them without a joker. When all cards are in groups, press Declare. The others get points for their loose cards.', 'Do sequence chahiye, unmein ek bina joker ke. Saare patte group mein aa jaayein toh Declare dabao. Baaki logon ko khule patton ke point lagte hain.') },
    ],
    tips: [
      { id: 'hand', at: 'table', when: (t) => t.ev.k === 'turn' || (myTurn(t) && t.g.can.drawClosed), text: () => tr('Your cards are already sorted into groups. The sign under each group says if it is done. Loose cards show their points.', 'Tumhare patte pehle se group mein lage hain. Har group ke neeche likha hai ki bana ya nahi. Khule patton pe unke point likhe hain.') },
      { id: 'draw', at: 'table', when: (t) => myTurn(t) && t.g.can.drawClosed, text: () => tr('Take a card. The open one you can see, the closed one is a surprise. Take the open one only if it completes a group.', 'Ek patta uthao. Khula wala dikh raha hai, band wala kismat ka. Khula tabhi lo jab usse group ban raha ho.') },
      { id: 'throw', at: 'table', when: (t) => myTurn(t) && t.g.can.discard, text: () => tr('Now throw one. Big cards that fit nowhere go first: J, Q, K and A cost 10 points each.', 'Ab ek phenko. Pehle woh bade patte jo kahin nahi lagte: J, Q, K, A ke 10 10 point lagte hain.') },
      { id: 'open', when: (t) => t.ev.k === 'draw' && t.ev.from === 'open' && t.ev.seat !== t.you, text: (t) => tr(<><b>{nameOf(t, Number(t.ev.seat))}</b> took a card everybody saw, so they need cards near it. Do not throw those.</>, <><b>{ne(t, Number(t.ev.seat))}</b> khula patta uthaya, matlab unhe uske aas paas ke patte chahiye. Aise patte mat phenko.</>) },
    ],
    done: (t) => !!t.rest?.gate && t.g.phase === 'over',
  },
  ludo: {
    opts: {},
    slides: () => [
      { pic: <div class="ls-row"><Dice n={6} /><Icon name="next" /><Tok s={3} /></div>, title: tr('A 6 brings a token out', '6 aaye toh goti bahar'), text: tr('All four of your tokens start at home. Roll a 6 and one comes out. After a 6 you roll again.', 'Tumhari chaaron goti ghar mein hain. 6 aane pe ek bahar aati hai, aur 6 ke baad ek baari aur milti hai.') },
      { pic: <div class="ls-row"><Tok s={3} /><Icon name="next" /><span class="hit"><Tok s={0} /></span></div>, title: tr('Land on someone and they go home', 'Kisi pe pahunche toh woh wapas ghar'), text: tr('A single token can be caught. Two together are safe, and so are the star squares.', 'Akeli goti kat sakti hai. Do saath hon toh nahi, aur star wale khaane pe bhi nahi.') },
      { pic: <div class="ls-row"><Tok s={3} /><Tok s={3} /><Tok s={3} /><Tok s={3} /><Icon name="next" /><Icon name="star" size={64} /></div>, title: tr('All four to the middle', 'Chaaron ko beech mein pahunchao'), text: tr('Go once round the board, then up your own coloured lane. The first to bring all four home wins.', 'Poora board ghoom ke apne color ke raaste se andar. Jiske chaaron pehle pahunche woh jeeta.') },
    ],
    tips: [
      { id: 'roll', at: 'table', when: (t) => myTurn(t) && t.g.canRoll, text: () => tr('Your turn. Tap the die or the button to roll.', 'Tumhari baari. Paase ko ya button ko chhuo.') },
      { id: 'pass', when: (t) => t.ev.k === 'roll' && !!t.ev.pass, text: (t) => tr(<><b>{nameOf(t, Number(t.ev.seat))}</b> did not get a 6, so nothing can move and the turn goes on to the next player.</>, <><b>{ka(t, Number(t.ev.seat))}</b> 6 nahi aaya, isliye koi goti nahi chali aur baari agle ki.</>) },
      { id: 'move', at: 'table', when: (t) => myTurn(t) && t.g.phase === 'move', text: () => tr('Tokens that can move are glowing. The ring on the board shows where each would land. A red ring catches someone.', 'Jo goti chal sakti hai woh chamak rahi hai. Board pe gola dikhata hai woh kahan pahunchegi. Laal gola matlab kisi ko kaatogi.') },
      { id: 'catch', when: (t) => t.ev.k === 'move' && Array.isArray(t.ev.captured) && t.ev.captured.length > 0, text: (t) => tr(<><b>{nameOf(t, Number(t.ev.seat))}</b> caught a token. It starts from home again, and catching gives one more roll.</>, <><b>{ne(t, Number(t.ev.seat))}</b> goti kaati. Woh phir ghar se chalegi, aur kaatne wale ko ek baari aur.</>) },
    ],
    done: (t) => t.g.turns >= 28 && t.turn === t.you,
  },
  rangoli: {
    opts: {},
    slides: () => [
      { pic: <RPic ids={[10, 14, 36]} win={[1, 2]} note={[tr('on top', 'upar'), tr('same colour', 'wahi color'), tr('same number', 'wahi number')]} />, title: tr('Match the card on top', 'Upar wale patte se milao'), text: tr('Play a card with the same colour, the same number or the same sign.', 'Wahi color, wahi number ya wahi nishaan ka patta khelo.') },
      { pic: <RPic ids={[19, 21, 23]} note={['Ruko', 'Ulta', '+2']} />, title: tr('Some cards do something', 'Kuch patte kamaal karte hain'), text: tr('Ruko: the next player misses a turn. Ulta: play turns around. +2: the next player draws two.', 'Ruko: agle ki baari gayi. Ulta: khel ulti taraf. +2: agla do patte uthaye.') },
      { pic: <RPic ids={[100, 104]} note={['Rang', 'Rang +4']} />, title: tr('First without cards wins', 'Jiske patte pehle khatam, woh jeeta'), text: tr('Rang goes on anything and you choose the colour. If nothing fits, draw a card.', 'Rang kisi pe bhi chalta hai aur color tum chunte ho. Kuch na mile toh ek patta uthao.') },
    ],
    tips: [
      { id: 'turn', at: 'table', when: (t) => myTurn(t) && t.g.legal?.length > 0, text: () => tr('Your turn. Bright cards fit, dull ones do not. The ring round the pile shows the colour now and which way play goes.', 'Tumhari baari. Saaf dikhne wale patte chalenge, dhundhle nahi. Dher ke gird gola abhi ka color aur khel ki disha dikhata hai.') },
      { id: 'draw', at: 'table', when: (t) => myTurn(t) && t.g.canDraw && !t.g.legal?.length, text: () => tr('Nothing fits, so draw a card. If it fits you may play it at once.', 'Kuch match nahi, toh ek patta uthao. Woh chale toh turant khel sakte ho.') },
      { id: 'act', when: (t) => t.ev.k === 'play' && (!!t.ev.penalty || t.ev.skipped !== undefined), text: () => tr('That was an action card. The board at the top says who misses a turn or draws, and because of whom.', 'Yeh kamaal wala patta tha. Upar patti pe likha hai kiski baari gayi ya kisne patte uthaye, aur kiski wajah se.') },
      { id: 'last', when: (t) => t.ev.k === 'play' && !!t.ev.lastCard && !t.ev.out, text: (t) => tr(<><b>{nameOf(t, Number(t.ev.seat))}</b> has one card left. Make them draw if you can.</>, <><b>{ka(t, Number(t.ev.seat), 'ke')}</b> paas ek hi patta bacha. Ho sake toh unse patte uthwao.</>) },
    ],
    done: (t) => !!t.rest?.gate && !!t.g.reveal,
  },
  solitaire: {
    opts: { drawCount: 1 },
    slides: () => [
      { pic: <Pic cards={[c(10, 0), c(9, 1), c(8, 2)]} />, title: tr('Big to small, red on black', 'Bade se chhota, laal pe kaala'), text: tr('In the seven columns put a smaller card on a bigger one, with the colours taking turns.', 'Saat column mein bade patte pe chhota rakho, ek laal ek kaala.') },
      { pic: <Pic cards={[c(14, 1), c(2, 1), c(3, 1)]} note={['1', '2', '3']} />, title: tr('Send each suit up from the Ace', 'Har color ko A se upar bhejo'), text: tr('Aces go to the four places at the side. Then 2, 3 and so on up to the King. All 52 up and you have won.', 'A chaar khaali jagah pe jaate hain, phir usi pe 2, 3 aur aage K tak. Saare 52 upar toh jeet.') },
      { pic: <Pic cards={[null, c(13, 2)]} />, title: tr('Stuck? Open the pack', 'Atke? Gaddi kholo'), text: tr('Tap the pack for a new card. Empty columns take a King. Hint shows a good move, and Undo takes one back.', 'Gaddi chhuo toh naya patta aata hai. Khaali column mein K jaata hai. Madad acchi chaal dikhata hai, Wapas se chaal lauta sakte ho.') },
    ],
    tips: [], done: () => false,
  },
};
export const lessonOf = (g: GameId): Lesson | undefined => LESSONS[g];

/* ------------------------------------------------------------------ the teacher */

interface State { table: string; at: 'slides' | 'play' | 'end' | 'off'; i: number; tip: { id: string; text: ComponentChildren; at: 'table' | 'hand' } | null; seen: string[]; graduated: boolean }
const coach = signal<State | null>(null);
const learnt = (g: GameId) => { if (!settings.value.learned.includes(g)) saveSettings({ learned: [...settings.value.learned, g] }); };

/** Called after each view has been shown: is there something the player sees for the first time? */
export function coachStep(t: TableView, prev: TableView | null): void {
  const s = coach.value, lt = localTable(); if (!s || !lt?.o.learn || s.table !== t.id || s.at !== 'play' || s.tip || t.ev.k === 'sync') return; const L = LESSONS[t.game]!;
  if (!s.graduated && L.done(t)) { const wait = t.rest?.gate ? 3600 : 0; setTimeout(() => { const q = coach.value; if (q && q.table === t.id && q.at === 'play') coach.value = { ...q, graduated: true }; }, wait); return; }
  const tip = L.tips.find((x) => { if (s.seen.includes(x.id)) return false; try { return x.when(t, prev); } catch { return false; } }); if (!tip) return;
  // let the win be seen on the table before it is explained
  const wait = t.ev.k === 'play' && typeof t.ev.trickWinner === 'number' ? 1500 : t.ev.k === 'move' ? 900 : 350; coach.value = { ...s, seen: [...s.seen, tip.id] };
  setTimeout(() => { const q = coach.value; if (!q || q.table !== t.id || q.at !== 'play') return; localTable()?.hold(true); sfx.pop(); coach.value = { ...q, tip: { id: tip.id, text: tip.text(t), at: tip.at ?? 'hand' } }; }, wait);
}

export function Coach({ view, advise }: { view: TableView; advise?: () => void }) {
  const s = coach.value; const L = LESSONS[view.game]!; const lt = localTable();
  useEffect(() => { if (!s || s.table !== view.id) { coach.value = { table: view.id, at: 'slides', i: 0, tip: null, seen: [], graduated: false }; localTable()?.hold(true); } }, [view.id]);
  // on the player's turn the teacher always has an idea
  const mine = view.turn === view.you && !view.over; useEffect(() => { if (s?.at === 'play' && !s.tip && mine) { const i = setTimeout(() => advise?.(), 700); return () => clearTimeout(i); } }, [view.seq, s?.at, s?.tip, mine]);
  if (!s || s.table !== view.id || s.at === 'off' || !lt) return null;
  const quit = () => { learnt(view.game); coach.value = { ...s, at: 'off', tip: null }; lt.hold(false); };
  if (s.at === 'slides') {
    const l = L.slides(); const x = l[s.i]; const last = s.i === l.length - 1;
    return (
      <div class="lesson-bg"><div class="lesson">
        <div class="ls-top"><LangPick /><button class="link-btn" onClick={quit}>{tr('I know this game', 'Mujhe aata hai')}</button></div>
        <div class="ls-pic" key={s.i}>{x.pic}</div>
        <div class="ls-say"><Avatar avatar={0} size={74} /><div key={s.i}><h3>{x.title}</h3><p>{x.text}</p></div></div>
        <div class="ls-nav"><span class="ls-dots">{l.map((_, i) => <i class={i === s.i ? 'on' : ''} />)}</span>{s.i > 0 && <Btn kind="glass" onClick={() => { coach.value = { ...s, i: s.i - 1 }; }}>{tr('Back', 'Peeche')}</Btn>}<Btn kind="green" onClick={() => { if (!last) coach.value = { ...s, i: s.i + 1 }; else { coach.value = { ...s, at: 'play' }; lt.hold(false); } }}>{last ? tr('Start playing', 'Khelna shuru') : tr('Next', 'Aage')}<Icon name="next" size={20} /></Btn></div>
      </div></div>
    );
  }
  if (s.tip) return (
    <div class={'coach at-' + s.tip.at} key={s.tip.id}>
      <Avatar avatar={0} size={78} />
      <div class="co-say"><p>{s.tip.text}</p><div class="co-btn"><button class="link-btn" onClick={quit}>{tr('Stop teaching', 'Seekhna band')}</button><Btn small kind="green" onClick={() => { coach.value = { ...s, tip: null }; lt.hold(false); }}>{tr('Got it', 'Samajh gaya')}</Btn></div></div>
    </div>
  );
  if (s.graduated && s.at === 'play') return (
    <div class="coach at-hand grad">
      <Avatar avatar={0} size={78} />
      <div class="co-say"><p><b>{tr(`That is ${gameInfo(view.game).name}!`, `Bas, yahi hai ${gameInfo(view.game).name}!`)}</b> {tr('You have seen a whole round. Play on here, or start a full practice game.', 'Tumne poora round dekh liya. Yahin khelte raho, ya poora practice game shuru karo.')}</p>
        <div class="co-btn"><Btn small kind="glass" onClick={() => { learnt(view.game); coach.value = { ...s, at: 'off' }; }}>{tr('Play on here', 'Yahin khelo')}</Btn><Btn small kind="green" onClick={() => { learnt(view.game); coach.value = null; startPractice(view.game); }}>{tr('Full game', 'Poora game')}</Btn></div>
      </div>
    </div>
  );
  return <button class="co-chip" onClick={quit} title={tr('Stop teaching', 'Seekhna band')}><Avatar avatar={0} size={34} /><span>{tr('Learning', 'Seekh rahe ho')}</span><Icon name="close" size={14} /></button>;
}
