import { useEffect, useState } from 'react';
import type { FoundTrack, WhoRound } from '../../types/game';
import RoundClock, { useRoundSeconds } from '../../components/shared/RoundClock';
import { cn } from '../../components/ui/cn';
import { brand, brandAssets } from '../../config/brand';
import FadeOut from './FadeOut';
import { Mascot, overlayContentClass, overlayFrameClass, purpleOverlayBackground } from './overlayParts';
import Vinyl from './Vinyl';

const MAX_SCORED_PLAYERS = 6;
// Le fondu de sortie de 450 ms complète les six secondes de révélation.
const REVEAL_MS = 5_550;
const STEPS = ['Choisis un thème en secret', 'Trouve le morceau qui colle', 'Devine qui a mis quoi'];
const ANSWER_LABELS = ['Qui l’a choisi ?', 'Pour quel thème ?'];

function Themes({ themes }: { themes: string[] }) {
  return (
    <ul className="who-themes" aria-label="Thèmes de la manche">
      {themes.map((theme, index) => (
        <li key={theme} style={{ animationDelay: `${index * 85}ms` }}>{theme}</li>
      ))}
    </ul>
  );
}

function Picking({ round }: { round: WhoRound }) {
  const { expected, ready, themes } = round;
  const progress = expected ? Math.min(ready.length / expected, 1) : 0;
  return (
    <div className="who-content who-enter">
      <div className="who-prompt">
        <h3>Choisissez un thème<br />et un morceau</h3>
        {round.remainingMs !== undefined && <RoundClock round={round} className="who-clock" />}
      </div>
      <Themes themes={themes} />
      <div className="who-picking-progress">
        <b>Prêts ({ready.length}/{expected ?? '?'})</b>
        <div className="who-meter" aria-hidden="true"><span style={{ width: `${progress * 100}%` }} /></div>
      </div>
    </div>
  );
}

function TrackStage({ track, round, paused }: { track: FoundTrack; round: WhoRound; paused: boolean }) {
  const [artworkFailed, setArtworkFailed] = useState(false);
  const cover = artworkFailed ? undefined : track.artworkUrl;
  const guessing = round.phase === 'guessing';
  const spinning = !paused && round.running === true;
  const seconds = useRoundSeconds(guessing ? null : round);
  const next = round.number < round.total ? 'Prochain morceau' : round.round < round.rounds ? 'Prochaine manche' : 'Classement final';
  return (
    <>
      {cover && <img className="who-artwork-light" src={cover} alt="" onError={() => setArtworkFailed(true)} />}
      <div className="who-track">
        <div className="who-track-visuals">
          <img className="who-track-brand" src={brandAssets.logo} alt={`Logo ${brand.name}`} />
          <div className="who-record">
            <Vinyl spinning={spinning} className={cn('tw:absolute tw:inset-y-0 tw:right-0 tw:h-full', cover && 'tw:motion-safe:animate-vinyl-slide')} />
            {cover && <img className="who-cover tw:motion-safe:animate-artwork-in" src={cover} alt="Jaquette du morceau" onError={() => setArtworkFailed(true)} />}
          </div>
        </div>
        <div className="who-track-info">
          <span className="who-label">Morceau {round.number} sur {round.total}</span>
          <p className="who-track-title" title={track.title}>{track.title}</p>
          <p className="who-track-artist" title={track.artist}>{track.artist}</p>
        </div>
        {guessing && round.remainingMs !== undefined && <RoundClock round={round} className="who-clock" />}
        {!guessing && seconds !== null && (
          <div className="who-next" aria-label={next}>
            <span className="who-label">{next}</span>
            <strong>{Math.ceil(seconds)} s</strong>
          </div>
        )}
      </div>
    </>
  );
}

function Answer({ round }: { round: WhoRound }) {
  const winners = (round.results ?? []).filter(({ points }) => points > 0);
  const values = [round.answer?.who, round.answer?.theme];
  return (
    <div className="who-answer who-enter">
      <dl className="who-answer-cards">
        {ANSWER_LABELS.map((label, index) => (
          <div key={label}>
            <dt className="who-label">{label}</dt>
            <dd title={values[index]}>{values[index]}</dd>
          </div>
        ))}
      </dl>
      {winners.length ? (
        <ul className="who-points" aria-label="Points gagnés sur ce morceau">
          {winners.slice(0, MAX_SCORED_PLAYERS).map(({ pseudo, points }) => (
            <li key={pseudo} title={pseudo}><span>{pseudo}</span> <b>+{points}</b></li>
          ))}
          {winners.length > MAX_SCORED_PLAYERS && <li>+ {winners.length - MAX_SCORED_PLAYERS} autres</li>}
        </ul>
      ) : <p className="who-result-note">Personne n’a trouvé !</p>}
    </div>
  );
}

function Finale({ ranking = [] }: { ranking?: WhoRound['ranking'] }) {
  const best = ranking[0]?.score ?? 0;
  const champions = ranking.filter(({ score }) => score > 0 && score === best);
  const names = champions.map(({ pseudo }) => pseudo);
  return (
    <div className="who-content who-finale who-enter">
      <Mascot className="who-mascot" imageClass="tw:motion-safe:animate-mascot-jump" />
      <div>
        <p className="who-label">Classement final</p>
        <h3 title={names.join(' & ')}>{names.slice(0, 3).join(' & ') || 'Partie terminée'}</h3>
        {names.length > 3 && <p className="who-result-note">+ {names.length - 3} ex æquo</p>}
        <p className="who-result-note">{best ? `${best} point${best > 1 ? 's' : ''}` : 'Aucun point !'}</p>
      </div>
    </div>
  );
}

function WhoStage({ round, paused }: { round: WhoRound | null; paused: boolean }) {
  const phase = round?.phase ?? 'lobby';
  const activeTrack = round && (phase === 'guessing' || phase === 'revealed') ? round.track : undefined;
  return (
    <section className="who-stage stage-units" aria-label="Scène de Qui a mis ça ?" data-phase={phase}>
      <header className="who-header">
        <h2>Qui a mis ça ?</h2>
        {round && phase !== 'lobby' && phase !== 'finished' && <span className="who-label">Manche {round.round} sur {round.rounds}</span>}
      </header>
      {phase === 'lobby' && (
        <div className="who-content who-lobby who-enter">
          <Mascot className="who-mascot" imageClass="tw:motion-safe:animate-idle-float" />
          <div>
            <ol>{STEPS.map((step, index) => <li key={step} style={{ animationDelay: `${index * 110}ms` }}>{step}</li>)}</ol>
            <p className="who-result-note">Rejoignez la partie sur votre téléphone.</p>
          </div>
        </div>
      )}
      {round && phase === 'picking' && <Picking key={round.id} round={round} />}
      {round && (phase === 'guessing' || phase === 'revealed') && (
        <div className="who-content" key={`${round.id}:${round.number}`}>
          {activeTrack && <TrackStage key={activeTrack.id} track={activeTrack} round={round} paused={paused} />}
          {phase === 'guessing' ? (
            <div className="who-prompt who-enter">
              <h3>Qui l’a mis, et pour quel thème ?</h3>
              <span className="who-response" key={round.answered}>{round.answered} réponse{round.answered === 1 ? '' : 's'}</span>
            </div>
          ) : <Answer round={round} />}
          {phase === 'guessing' && <Themes themes={round.themes} />}
        </div>
      )}
      {round && phase === 'finished' && <Finale ranking={round.ranking} />}
    </section>
  );
}

/** Le direct a droit au plein écran ; un spectateur qui arrive après lit déjà la réponse sur la scène. */
export function WhoRevealOverlay({ round }: { round: WhoRound }) {
  const [phase, setPhase] = useState(round.phase);
  const [visible, setVisible] = useState(false);

  if (round.phase !== phase) {
    setPhase(round.phase);
    setVisible(phase === 'guessing' && round.phase === 'revealed');
  }
  useEffect(() => {
    if (!visible) return;
    const timeout = window.setTimeout(() => setVisible(false), REVEAL_MS);
    return () => window.clearTimeout(timeout);
  }, [visible]);

  return (
    <FadeOut>
      {visible && round.answer ? (
        <section
          aria-label="Révélation du morceau"
          className={cn(overlayFrameClass, purpleOverlayBackground, 'tw:z-[1100] tw:motion-safe:animate-buzz-flash tw:[--fade-out-duration:0.45s] tw:motion-reduce:[--fade-out-duration:1ms]')}
        >
          <div className={cn(overlayContentClass, 'who-reveal')}>
            <Mascot className="tw:h-[min(19vh,26vw)]" imageClass="tw:motion-safe:animate-mascot-pop" />
            <h2>Le morceau était signé…</h2>
            <p className="who-reveal-name tw:motion-safe:animate-slam-pseudo">{round.answer.who}</p>
            <p className="who-reveal-theme tw:motion-safe:animate-slam-title">« {round.answer.theme} »</p>
            {round.track && (
              <div className="who-reveal-track tw:motion-safe:animate-lyrics-in" role="group" aria-label="Morceau joué">
                <p className="who-reveal-track-title">{round.track.title}</p>
                <p className="who-reveal-artist">{round.track.artist}</p>
              </div>
            )}
          </div>
        </section>
      ) : null}
    </FadeOut>
  );
}

export default WhoStage;
