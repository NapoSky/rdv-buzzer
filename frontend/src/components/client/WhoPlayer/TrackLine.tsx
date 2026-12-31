import React from 'react';
import type { FoundTrack } from '../../../types/game';

const TrackLine = ({ track }: { track: FoundTrack }) => (
  <span className="tw:flex tw:min-w-0 tw:flex-1 tw:items-center tw:gap-3 tw:text-left">
    <img className="tw:size-11 tw:shrink-0 tw:rounded tw:object-cover" src={track.artworkUrl ?? '/default-album-art.png'} alt="" />
    <span className="tw:min-w-0 tw:flex-1">
      <b className="tw:block tw:truncate">{track.title}</b>
      <span className="tw:block tw:truncate tw:text-[0.85rem] tw:opacity-75">{track.artist}</span>
    </span>
  </span>
);

export default TrackLine;
