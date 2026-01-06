import React, { useMemo, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getStreamElectronicProgramGuide, Stream } from '@renderer/api/xtream-service';

type ElectronicProgramGuide = {
  id: string;
  epg_id: string;
  channel_id: string;
  start: string;
  end: string;
  lang: string;
  title: string;
  description: string;
  start_timestamp: number;
  stop_timestamp: number;
  now_playing: number;
  has_archive: number;
};

interface ChannelRowProps {
  stream: Stream;
  minTime: number;
  pixelsPerHour: number;
}

const ChannelRow: React.FC<ChannelRowProps> = ({ stream, minTime, pixelsPerHour }) => {
  const { data: programs = [], isLoading } = useQuery({
    queryKey: ['epg', stream.stream_id],
    queryFn: () => getStreamElectronicProgramGuide(stream.stream_id),
    staleTime: Infinity,
  });

  const getProgramStyle = (program: ElectronicProgramGuide) => {
    const startOffset = (program.start_timestamp - minTime) / 3600; // hours from start
    const duration = (program.stop_timestamp - program.start_timestamp) / 3600; // duration in hours

    return {
      left: `${startOffset * pixelsPerHour}px`,
      width: `${duration * pixelsPerHour}px`,
    };
  };

  if (isLoading) {
    return (
      <div className="h-24 border-b border-border bg-background/50 flex items-center px-4">
        <div className="text-sm text-muted-foreground">Loading...</div>
      </div>
    );
  }

  return (
    <div className="h-24 border-b border-border bg-background/50 relative">
      {programs.map((program) => {
        const style = getProgramStyle(program);
        const width = parseFloat(style.width);
        const showDetails = width > 120;

        return (
          <div
            key={program.id}
            className={`
              absolute top-2 bottom-2 px-3 py-2 rounded-md border transition-colors cursor-pointer
              overflow-hidden
              ${program.now_playing
                ? 'bg-primary text-primary-foreground border-primary/50 shadow-sm'
                : 'bg-card text-card-foreground border-border hover:bg-accent hover:text-accent-foreground'
              }
            `}
            style={style}
            title={`${program.title}\n${program.start} - ${program.end}${program.description ? '\n' + program.description : ''}`}
          >
            <div className="font-semibold text-sm truncate">
              {program.title}
            </div>
            {showDetails && (
              <>
                <div className="text-xs opacity-70 truncate mt-0.5">
                  {program.description || 'No description'}
                </div>
                <div className="text-xs opacity-60 mt-1">
                  {program.start} - {program.end}
                </div>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
};

interface EPGViewerProps {
  streams: Stream[];
}

const EPGViewer: React.FC<EPGViewerProps> = ({ streams }) => {
  const timelineRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  // Calculate 48-hour timeline starting from current hour
  const { startTime, hours, totalHours, pixelsPerHour, currentTimeOffset } = useMemo(() => {
    const now = new Date();
    // Round down to current hour
    const startHour = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), 0, 0, 0);
    const startTimestamp = Math.floor(startHour.getTime() / 1000);

    // Generate 48 hours worth of time slots
    const hourSlots: Date[] = [];
    for (let i = 0; i <= 48; i++) {
      const time = new Date(startHour.getTime() + (i * 3600 * 1000));
      hourSlots.push(time);
    }

    // Calculate pixels per hour (adjustable for zoom)
    const pxPerHour = 200;

    // Calculate current time position for the red line
    const currentTimestamp = Math.floor(Date.now() / 1000);
    const offsetHours = (currentTimestamp - startTimestamp) / 3600;
    const currentOffset = offsetHours * pxPerHour;

    return {
      startTime: startTimestamp,
      hours: hourSlots,
      totalHours: 48,
      pixelsPerHour: pxPerHour,
      currentTimeOffset: currentOffset,
    };
  }, []);

  // Sync horizontal scroll between timeline and content
  const handleTimelineScroll = () => {
    if (timelineRef.current && contentRef.current) {
      contentRef.current.scrollLeft = timelineRef.current.scrollLeft;
    }
  };

  const handleContentScroll = () => {
    if (timelineRef.current && contentRef.current) {
      timelineRef.current.scrollLeft = contentRef.current.scrollLeft;
    }
  };

  const formatTime = (date: Date) => {
    const hours = date.getHours();
    const period = hours >= 12 ? 'PM' : 'AM';
    const displayHours = hours % 12 || 12;
    return `${displayHours}:00 ${period}`;
  };

  const formatDate = (date: Date) => {
    return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  };

  const gridWidth = totalHours * pixelsPerHour;

  return (
    <div className="h-full bg-background flex flex-col">
      {/* Header */}
      <div className="p-6 pb-4 flex-shrink-0">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold text-foreground">TV Guide</h1>
            <p className="text-sm text-muted-foreground mt-1">
              {formatDate(new Date())} - 48 Hour View
            </p>
          </div>
          <div className="text-sm text-muted-foreground">
            {new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
          </div>
        </div>
      </div>

      {/* Guide Container */}
      <div className="flex-1 flex flex-col overflow-hidden mx-6 mb-6 border border-border rounded-lg bg-card shadow-sm">
        {/* Timeline Header */}
        <div className="flex border-b border-border bg-muted/50 flex-shrink-0">
          {/* Channel Label Space */}
          <div className="w-48 flex-shrink-0 border-r border-border px-4 py-3 font-semibold text-sm">
            Channel
          </div>

          {/* Scrollable Timeline */}
          <div className="flex-1 overflow-hidden relative">
            <div
              ref={timelineRef}
              className="overflow-x-auto overflow-y-hidden scrollbar-thin"
              onScroll={handleTimelineScroll}
            >
              <div className="flex h-12" style={{ width: `${gridWidth}px` }}>
                {hours.map((hour, idx) => (
                  <div
                    key={idx}
                    className="border-r border-border px-3 py-2 flex-shrink-0"
                    style={{ width: `${pixelsPerHour}px` }}
                  >
                    <div className="text-sm font-semibold">{formatTime(hour)}</div>
                    {idx % 6 === 0 && (
                      <div className="text-xs text-muted-foreground">{formatDate(hour)}</div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Content Area */}
        <div className="flex flex-1 overflow-hidden">
          {/* Channel Names */}
          <div className="w-48 flex-shrink-0 border-r border-border overflow-y-auto bg-muted/30">
            {streams.map((stream) => (
              <div
                key={stream.stream_id}
                className="h-24 border-b border-border flex items-center px-4"
                title={stream.name}
              >
                <div className="text-sm font-medium line-clamp-2">{stream.name}</div>
              </div>
            ))}
          </div>

          {/* Program Grid */}
          <div
            ref={contentRef}
            className="flex-1 overflow-auto scrollbar-thin relative"
            onScroll={handleContentScroll}
          >
            {/* Current Time Indicator Line */}
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-red-500 z-10 pointer-events-none"
              style={{ left: `${currentTimeOffset}px` }}
            >
              <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 w-3 h-3 bg-red-500 rounded-full" />
            </div>

            <div style={{ width: `${gridWidth}px` }}>
              {streams.map((stream) => (
                <ChannelRow
                  key={stream.stream_id}
                  stream={stream}
                  minTime={startTime}
                  pixelsPerHour={pixelsPerHour}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default EPGViewer;
