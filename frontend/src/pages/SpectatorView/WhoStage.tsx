import type { WhoRound } from '../../types/game';
import { cn } from '../../components/ui/cn';
import RoundClock, { useRoundSeconds } from '../../components/shared/RoundClock';

const MAX_WINNERS = 6;
const STEPS = ['Choisis un thème en secret', 'Trouve le morceau qui colle', 'Devine qui a mis quoi'];

/** Scène de « Qui a mis ça ? » : les thèmes pendant le choix, puis le morceau, puis son auteur. */
function WhoStage({ round }: { round: WhoRound }) {
  const { phase, themes, ready, expected, track, answer, results = [], number, total, ranking = [] } = round;
  const seconds = Math.ceil(useRoundSeconds(round) ?? 0);
  const champions = ranking.filter(({ score }) => score > 0 && score === ranking[0].score);
  const winners = results.filter(({ points }) => points > 0);

  return (
    <div className="tw:flex tw:size-full tw:min-h-0 tw:flex-col tw:items-center tw:justify-center tw:gap-[min(2.5vh,3cqw)] tw:text-center tw:spec-md:gap-3">
      <h2 className="tw:m-0 tw:text-[clamp(1.2rem,min(4.5vh,7cqw),3.2rem)] tw:leading-none tw:font-black">🕵️ Qui a mis ça ?</h2>
      {phase !== 'lobby' && phase !== 'finished' && <p className="tw:m-0 tw:text-[clamp(0.9rem,2.4vh,1.5rem)] tw:leading-none tw:font-semibold tw:opacity-75">Manche {round.round} sur {round.rounds}{answer && round.remainingMs !== undefined && ` · La suite dans ${seconds} s`}</p>}

      {phase === 'picking' && <RoundClock round={round} className="tw:w-[clamp(56px,min(15vh,18cqw),200px)]" />}
      {phase === 'lobby' && (
        <ol className="tw:m-0 tw:flex tw:list-none tw:flex-col tw:gap-[min(2vh,2.4cqw)] tw:p-0 tw:text-left tw:text-[clamp(1rem,min(4vh,5cqw),2.8rem)] tw:font-bold">
          {STEPS.map((step, index) => <li key={step}><span className="tw:mr-3 tw:text-brand tw:dark:text-brand-neon">{index + 1}</span>{step}</li>)}
        </ol>
      )}

      {phase === 'finished' && (
        <div className="tw:max-w-full" role="status">
          <p className="tw:m-0 tw:text-[clamp(1.1rem,min(4vh,5cqw),2.8rem)] tw:font-bold">{champions.length ? '🏆 Partie gagnée par' : 'Partie terminée'}</p>
          <p className="tw:m-0 tw:line-clamp-3 tw:text-[clamp(1.6rem,min(11vh,9cqw),7rem)] tw:leading-[1.1] tw:font-black tw:wrap-anywhere tw:text-[#d97706] tw:dark:text-[#fbbf24]">
            {champions.length ? champions.map(({ pseudo }) => pseudo).join(' & ') : 'Aucun point !'}
          </p>
          {champions.length > 0 && <p className="tw:m-0 tw:mt-1 tw:text-[clamp(1rem,min(3.8vh,5cqw),2.6rem)] tw:font-bold">{champions[0].score} point{champions[0].score > 1 ? 's' : ''}</p>}
        </div>
      )}

      {phase !== 'finished' && track && (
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
      ) : phase !== 'lobby' && phase !== 'finished' && (
        <ul className="tw:m-0 tw:grid tw:w-full tw:max-w-[1100px] tw:list-none tw:grid-cols-2 tw:gap-[min(1.6vh,2cqw)] tw:p-0">
          {themes.map(theme => (
            <li key={theme} className={cn('tw:flex tw:items-center tw:justify-center tw:rounded-card tw:bg-brand/15 tw:px-3 tw:py-1 tw:leading-[1.15] tw:font-bold', phase === 'picking' ? 'tw:min-h-[min(11vh,14cqw)] tw:text-[clamp(0.95rem,min(3.8vh,4.4cqw),2.6rem)]' : 'tw:min-h-[min(8vh,10cqw)] tw:text-[clamp(0.85rem,min(2.8vh,3.6cqw),1.9rem)]')}>
              {theme}
            </li>
          ))}
        </ul>
      )}

      <p className="tw:m-0 tw:line-clamp-2 tw:text-[clamp(0.95rem,2.6vh,1.7rem)]">
        {phase === 'lobby' && 'Rejoignez la partie sur votre téléphone, on démarre bientôt !'}
        {phase === 'picking' && (ready.length ? `Prêts (${ready.length}/${expected ?? '?'}) : ${ready.join(', ')}` : 'Choisissez un thème et un morceau sur votre téléphone')}
        {phase === 'guessing' && 'Qui l’a mis, et pour quel thème ?'}
        {answer && (winners.length
          ? winners.slice(0, MAX_WINNERS).map(({ pseudo, points }) => `${pseudo} +${points}`).join(' · ') + (winners.length > MAX_WINNERS ? '…' : '')
          : 'Personne n’a trouvé !')}
      </p>
    </div>
  );
}

export default WhoStage;
