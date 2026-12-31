import type { WhoRound } from '../../types/game';
import { cn } from '../../components/ui/cn';
import RoundClock from '../../components/shared/RoundClock';

const MAX_WINNERS = 6;

/** Scène de « Qui a mis ça ? » : les thèmes pendant le choix, puis le morceau, puis son auteur. */
function WhoStage({ round }: { round: WhoRound }) {
  const { phase, themes, ready, track, answer, results = [], number, total } = round;
  const winners = results.filter(({ points }) => points > 0);

  return (
    <div className="tw:flex tw:size-full tw:min-h-0 tw:flex-col tw:items-center tw:justify-center tw:gap-[min(2.5vh,3cqw)] tw:text-center tw:spec-md:gap-3">
      <h2 className="tw:m-0 tw:text-[clamp(1.2rem,min(4.5vh,7cqw),3.2rem)] tw:leading-none tw:font-black">🕵️ Qui a mis ça ?</h2>

      {phase !== 'picking' && track && (
        <div className="tw:flex tw:max-w-full tw:items-center tw:gap-[2vh]">
          <img className="tw:size-[clamp(56px,min(17vh,20cqw),220px)] tw:shrink-0 tw:rounded-xl tw:object-cover tw:shadow-card" src={track.artworkUrl ?? '/default-album-art.png'} alt="Jaquette du morceau" />
          <div className="tw:min-w-0 tw:text-left">
            <p className="tw:m-0 tw:text-[0.9rem] tw:opacity-75">Morceau {number} sur {total}</p>
            <p className="tw:m-0 tw:line-clamp-2 tw:text-[clamp(1rem,min(3.6vh,5cqw),2.6rem)] tw:leading-[1.15] tw:font-bold tw:wrap-anywhere">{track.title}</p>
            <p className="tw:m-0 tw:truncate tw:text-[clamp(0.95rem,2.6vh,1.8rem)] tw:opacity-75">{track.artist}</p>
          </div>
          {phase === 'guessing' && <RoundClock round={round} className="tw:w-[clamp(56px,min(17vh,20cqw),220px)]" />}
        </div>
      )}

      {answer ? (
        <div className="tw:motion-safe:animate-lyrics-tick" role="status">
          <p className="tw:m-0 tw:text-[clamp(1.6rem,min(10vh,9cqw),7rem)] tw:leading-[1.05] tw:font-black tw:wrap-anywhere tw:text-[#d97706] tw:dark:text-[#fbbf24]">{answer.who}</p>
          <p className="tw:m-0 tw:mt-1 tw:text-[clamp(1rem,min(3.8vh,5cqw),2.6rem)] tw:font-bold">« {answer.theme} »</p>
        </div>
      ) : (
        <ul className="tw:m-0 tw:grid tw:w-full tw:max-w-[1100px] tw:list-none tw:grid-cols-2 tw:gap-[min(1.6vh,2cqw)] tw:p-0">
          {themes.map(theme => (
            <li key={theme} className={cn('tw:flex tw:items-center tw:justify-center tw:rounded-card tw:bg-brand/15 tw:px-3 tw:py-1 tw:leading-[1.15] tw:font-bold', phase === 'picking' ? 'tw:min-h-[min(14vh,18cqw)] tw:text-[clamp(0.95rem,min(3.8vh,4.4cqw),2.6rem)]' : 'tw:min-h-[min(8vh,10cqw)] tw:text-[clamp(0.85rem,min(2.8vh,3.6cqw),1.9rem)]')}>
              {theme}
            </li>
          ))}
        </ul>
      )}

      <p className="tw:m-0 tw:line-clamp-2 tw:text-[clamp(0.95rem,2.6vh,1.7rem)]">
        {phase === 'picking' && (ready.length ? `Prêts (${ready.length}) : ${ready.join(', ')}` : 'Choisissez un thème et un morceau sur votre téléphone')}
        {phase === 'guessing' && 'Qui l’a mis, et pour quel thème ?'}
        {answer && (winners.length
          ? winners.slice(0, MAX_WINNERS).map(({ pseudo, points }) => `${pseudo} +${points}`).join(' · ') + (winners.length > MAX_WINNERS ? '…' : '')
          : 'Personne n’a trouvé !')}
      </p>
    </div>
  );
}

export default WhoStage;
