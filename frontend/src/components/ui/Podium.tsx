import { cardClass } from './Card';
import { cn } from './cn';

export type RankingRow = { pseudo: string; score: number };

// Le premier au centre, plus haut que les deux autres
const steps = [
  { place: 1, medal: '🥈', className: 'tw:border-[#c0c0c0] tw:py-2' },
  { place: 0, medal: '🥇', className: 'tw:border-[#ffd700] tw:pt-4 tw:pb-2 tw:compact:pt-2' },
  { place: 2, medal: '🥉', className: 'tw:border-[#cd7f32] tw:py-2' },
];

const ordinal = (rank: number) => (rank === 1 ? '1er' : `${rank}e`);

// Le joueur par rapport à celui qui le précède, ou qui le suit s'il est en tête
export const standing = (ranking: RankingRow[], index: number) => {
  const rank = ordinal(index + 1);
  const other = ranking[index === 0 ? 1 : index - 1];
  if (!other) return rank;
  const gap = Math.abs(other.score - ranking[index].score);
  const points = `${gap} point${gap > 1 ? 's' : ''}`;
  if (index === 0) return gap ? `${rank}, ${points} d’avance` : `${rank}, à égalité`;
  return gap ? `${rank}, à ${points} du ${ordinal(index)}` : `${rank}, à égalité avec le ${ordinal(index)}`;
};

export default function Podium({ ranking, myIndex, className }: { ranking: RankingRow[]; myIndex: number; className?: string }) {
  return (
    <ol aria-label="Podium" className={cn('tw:m-0 tw:flex tw:shrink-0 tw:list-none tw:items-end tw:justify-center tw:gap-2 tw:p-0', className)}>
      {steps.map(({ place, medal, className: stepClass }) => ranking[place] && (
        <li
          key={place}
          className={cn(cardClass, 'tw:flex tw:min-w-0 tw:max-w-60 tw:flex-1 tw:flex-col tw:items-center tw:border-0 tw:border-b-4 tw:border-solid tw:px-2', stepClass, place === myIndex && 'tw:ring-2 tw:ring-brand')}
        >
          <span className="tw:text-2xl tw:leading-none tw:compact:text-lg">{medal}</span>
          <span className="tw:w-full tw:truncate tw:text-center tw:text-[0.9rem] tw:font-semibold">{ranking[place].pseudo}</span>
          <span className="tw:font-bold tw:leading-tight tw:text-brand tw:dark:text-brand-neon">{ranking[place].score}</span>
        </li>
      ))}
    </ol>
  );
}
