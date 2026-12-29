import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area
} from 'recharts';
import { Party, Position, VoteRecord, DEFAULT_PARTY_COLORS } from '../types';

interface AdminChartsProps {
  positions: Position[];
  parties: Party[];
  votes: VoteRecord[];
  tallies: {
    counts: { [positionId: string]: { [candidateId: string]: number } };
    totals: { [positionId: string]: number };
  };
}

export interface PartyStanding {
  name: string;
  color: string;
  symbolUrl?: string;
  votes: number;
  pct: number;
  candidatesCount: number;
}

export function computePartyStandings(
  positions: Position[],
  parties: Party[],
  votes: VoteRecord[]
): PartyStanding[] {
  const partyById = new Map<string, Party>();
  const partyByName = new Map<string, Party>();
  parties.forEach((p) => {
    partyById.set(p.id, p);
    partyByName.set(p.name.toLowerCase(), p);
  });

  const statsMap = new Map<string, { name: string; color: string; symbolUrl?: string; votes: number; candidatesCount: number }>();

  // Initialize registered parties so they appear even at 0 votes
  parties.forEach((p) => {
    statsMap.set(p.name.toLowerCase(), {
      name: p.name,
      color: p.color || DEFAULT_PARTY_COLORS[0],
      symbolUrl: p.symbolUrl,
      votes: 0,
      candidatesCount: 0
    });
  });

  // Count candidates per party
  positions.forEach((pos) => {
    (pos.candidates || []).forEach((cand) => {
      const registered =
        (cand.partyId ? partyById.get(cand.partyId) : undefined) ||
        (cand.partyName ? partyByName.get(cand.partyName.toLowerCase()) : undefined);
      const pName = registered?.name || cand.partyName?.trim() || 'Independent';
      const key = pName.toLowerCase();
      const existing = statsMap.get(key) || {
        name: pName,
        color:
          registered?.color ||
          (pName === 'Independent'
            ? '#64748b'
            : DEFAULT_PARTY_COLORS[statsMap.size % DEFAULT_PARTY_COLORS.length]),
        symbolUrl: registered?.symbolUrl || cand.signUrl,
        votes: 0,
        candidatesCount: 0
      };
      existing.candidatesCount += 1;
      statsMap.set(key, existing);
    });
  });

  // Tally votes per party from every ballot
  votes.forEach((v) => {
    if (!v.selections) return;
    Object.entries(v.selections).forEach(([posId, sel]) => {
      const pos = positions.find((p) => p.id === posId);
      const cand = pos?.candidates?.find((c) => c.id === sel.candidateId);
      const pId = cand?.partyId || sel.partyId;
      const pNameRaw = cand?.partyName || sel.partyName;
      const registered =
        (pId ? partyById.get(pId) : undefined) ||
        (pNameRaw ? partyByName.get(pNameRaw.toLowerCase()) : undefined);

      const pName = registered?.name || pNameRaw?.trim() || 'Independent';
      const key = pName.toLowerCase();
      const existing = statsMap.get(key) || {
        name: pName,
        color:
          registered?.color ||
          (pName === 'Independent'
            ? '#64748b'
            : DEFAULT_PARTY_COLORS[statsMap.size % DEFAULT_PARTY_COLORS.length]),
        symbolUrl: registered?.symbolUrl,
        votes: 0,
        candidatesCount: 0
      };
      existing.votes += 1;
      statsMap.set(key, existing);
    });
  });

  const rows = Array.from(statsMap.values()).sort((a, b) => b.votes - a.votes);
  const grandTotal = rows.reduce((sum, r) => sum + r.votes, 0);

  return rows.map((r) => ({
    ...r,
    pct: grandTotal > 0 ? (r.votes / grandTotal) * 100 : 0
  }));
}

export const AdminCharts: React.FC<AdminChartsProps> = ({
  positions,
  parties,
  votes,
  tallies
}) => {
  const partyStandings = useMemo(
    () => computePartyStandings(positions, parties, votes),
    [positions, parties, votes]
  );

  const partyPieData = useMemo(
    () => partyStandings.filter((p) => p.votes > 0),
    [partyStandings]
  );

  // Grouped party performance by position
  const groupedPositionData = useMemo(() => {
    const activePartyNames = partyStandings.map((p) => p.name);
    const partyById = new Map<string, Party>();
    parties.forEach((p) => partyById.set(p.id, p));

    return positions.map((pos) => {
      const row: Record<string, string | number> = {
        position: pos.title.length > 18 ? pos.title.slice(0, 16) + '…' : pos.title,
        fullTitle: pos.title
      };
      activePartyNames.forEach((name) => {
        row[name] = 0;
      });
      votes.forEach((v) => {
        const sel = v.selections?.[pos.id];
        if (!sel) return;
        const cand = pos.candidates?.find((c) => c.id === sel.candidateId);
        const pId = cand?.partyId || sel.partyId;
        const resolved = (pId && partyById.get(pId)?.name) || cand?.partyName || sel.partyName || 'Independent';
        row[resolved] = (Number(row[resolved]) || 0) + 1;
      });
      return row;
    });
  }, [positions, parties, votes, partyStandings]);

  // Turnout timeline (cumulative ballots sorted chronologically)
  const timelineData = useMemo(() => {
    if (votes.length === 0) return [];
    const sorted = [...votes].sort((a, b) => a.submittedAt - b.submittedAt);
    const buckets: { time: string; total: number }[] = [];
    sorted.forEach((v, idx) => {
      const d = new Date(v.submittedAt);
      const label = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const prev = buckets[buckets.length - 1];
      if (prev && prev.time === label) {
        prev.total = idx + 1;
      } else {
        buckets.push({ time: label, total: idx + 1 });
      }
    });
    return buckets;
  }, [votes]);

  // Position turnout comparison
  const positionTotalsData = useMemo(() => {
    return positions.map((p) => ({
      name: p.title.length > 18 ? p.title.slice(0, 16) + '…' : p.title,
      votes: tallies.totals[p.id] || 0
    }));
  }, [positions, tallies]);

  const totalPartyVotes = partyStandings.reduce((s, p) => s + p.votes, 0);

  return (
    <div className="space-y-4">
      {/* Row 1: Party Bar Chart + Party Share Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Party Total Votes Bar Graph */}
        <div className="lg:col-span-7 glass-panel rounded-[1.75rem] p-5 sm:p-6 flex flex-col justify-between space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Party-Based Vote Graph</h3>
              <p className="text-xs text-slate-500">
                Total votes won by each party across all positions
              </p>
            </div>
            <span className="text-xs font-semibold font-mono-tabular text-slate-600 whitespace-nowrap">
              {totalPartyVotes} votes
            </span>
          </div>

          {partyStandings.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-500 text-center px-4">
              Add parties and candidates to view live party-based graphs.
            </div>
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={partyStandings} margin={{ top: 8, right: 12, left: -16, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: '#475569' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(15,23,42,0.04)' }}
                    contentStyle={{
                      background: 'rgba(255,255,255,0.92)',
                      backdropFilter: 'blur(12px)',
                      border: '1px solid rgba(255,255,255,0.9)',
                      borderRadius: '14px',
                      boxShadow: '0 8px 24px rgba(15,23,42,0.1)',
                      fontSize: '12px'
                    }}
                    formatter={(value: any, _name: any, item: any) => [
                      `${value} votes (${Number(item?.payload?.pct || 0).toFixed(1)}%)`,
                      'Party Votes'
                    ]}
                  />
                  <Bar dataKey="votes" radius={[12, 12, 4, 4]} maxBarSize={56}>
                    {partyStandings.map((entry, index) => (
                      <Cell key={`bar-${index}`} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Party Percentage Donut Graph */}
        <div className="lg:col-span-5 glass-panel rounded-[1.75rem] p-5 sm:p-6 flex flex-col justify-between space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Party Vote Share</h3>
            <p className="text-xs text-slate-500">
              Percentage breakdown of all votes by party
            </p>
          </div>

          {partyPieData.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-500 text-center px-4">
              Votes will appear here as a donut chart once ballots are cast.
            </div>
          ) : (
            <div className="space-y-3">
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={partyPieData}
                      dataKey="votes"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={74}
                      paddingAngle={3}
                      strokeWidth={0}
                    >
                      {partyPieData.map((entry, idx) => (
                        <Cell key={`slice-${idx}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        background: 'rgba(255,255,255,0.94)',
                        backdropFilter: 'blur(12px)',
                        border: '1px solid rgba(255,255,255,0.9)',
                        borderRadius: '14px',
                        boxShadow: '0 8px 24px rgba(15,23,42,0.1)',
                        fontSize: '12px'
                      }}
                      formatter={(value: any, name: any, item: any) => [
                        `${value} (${Number(item?.payload?.pct || 0).toFixed(1)}%)`,
                        name
                      ]}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="grid grid-cols-1 gap-1.5 max-h-28 overflow-y-auto pr-1">
                {partyStandings.map((p) => (
                  <div key={p.name} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: p.color }}
                      />
                      <span className="text-slate-700 font-medium truncate">{p.name}</span>
                    </div>
                    <span className="font-mono-tabular text-slate-900 font-semibold shrink-0 ml-2">
                      {p.votes} ({p.pct.toFixed(1)}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Row 2: Party Performance Across Positions + Turnout Over Time */}
      {(positions.length > 0 || timelineData.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
          {positions.length > 0 && partyStandings.length > 0 && (
            <div className="glass-panel rounded-[1.75rem] p-5 sm:p-6 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Party vs Position Graph</h3>
                <p className="text-xs text-slate-500">
                  Compare each party&apos;s votes across every contested position
                </p>
              </div>

              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={groupedPositionData} margin={{ top: 8, right: 12, left: -16, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" vertical={false} />
                    <XAxis
                      dataKey="position"
                      tick={{ fontSize: 11, fill: '#475569' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(15,23,42,0.04)' }}
                      contentStyle={{
                        background: 'rgba(255,255,255,0.92)',
                        backdropFilter: 'blur(12px)',
                        border: '1px solid rgba(255,255,255,0.9)',
                        borderRadius: '14px',
                        boxShadow: '0 8px 24px rgba(15,23,42,0.1)',
                        fontSize: '12px'
                      }}
                    />
                    {partyStandings.map((party) => (
                      <Bar
                        key={party.name}
                        dataKey={party.name}
                        fill={party.color}
                        radius={[8, 8, 2, 2]}
                        maxBarSize={28}
                      />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          <div className="glass-panel rounded-[1.75rem] p-5 sm:p-6 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {timelineData.length > 0 ? 'Turnout Timeline' : 'Votes Per Position'}
              </h3>
              <p className="text-xs text-slate-500">
                {timelineData.length > 0
                  ? 'Cumulative ballots submitted over time'
                  : 'Total votes recorded for each position'}
              </p>
            </div>

            <div className="h-56 w-full">
              {timelineData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={timelineData} margin={{ top: 8, right: 12, left: -16, bottom: 8 }}>
                    <defs>
                      <linearGradient id="turnoutFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#059669" stopOpacity={0.32} />
                        <stop offset="95%" stopColor="#059669" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" vertical={false} />
                    <XAxis
                      dataKey="time"
                      tick={{ fontSize: 11, fill: '#475569' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        background: 'rgba(255,255,255,0.92)',
                        backdropFilter: 'blur(12px)',
                        border: '1px solid rgba(255,255,255,0.9)',
                        borderRadius: '14px',
                        boxShadow: '0 8px 24px rgba(15,23,42,0.1)',
                        fontSize: '12px'
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="total"
                      name="Ballots"
                      stroke="#059669"
                      strokeWidth={2.5}
                      fill="url(#turnoutFill)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={positionTotalsData} margin={{ top: 8, right: 12, left: -16, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <Bar dataKey="votes" fill="#0f172a" radius={[10, 10, 4, 4]} maxBarSize={44} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
