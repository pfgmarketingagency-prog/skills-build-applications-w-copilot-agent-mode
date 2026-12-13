import { useEffect, useState } from 'react';
import { getJson } from '../api/client.js';
import { CapabilityCard } from './CapabilityCard.js';

type WorkoutSuggestion = {
  title: string;
  focus?: string;
  reason?: string;
};

export default function Workouts() {
  const [suggestions, setSuggestions] = useState<WorkoutSuggestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const userEmail = 'mona@example.com';
    getJson<{ suggestions: WorkoutSuggestion[] }>(
      `/api/workouts/suggestions/${encodeURIComponent(userEmail)}`,
    )
      .then((data) => {
        if (active) setSuggestions(data.suggestions);
      })
      .catch((requestError: unknown) => {
        if (active) setError(requestError instanceof Error ? requestError.message : 'Unknown error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <CapabilityCard
      title="Workout suggestions"
      description="Recommend workouts from activity patterns."
      loading={loading}
      error={error}
      empty={suggestions.length === 0}
      emptyText="No workout suggestions available."
    >
      <ul className="list-group">
        {suggestions.map((suggestion, index) => (
          <li className="list-group-item" key={`${suggestion.title}-${index}`}>
            <strong>{suggestion.title}</strong>
            {suggestion.reason ? ` - ${suggestion.reason}` : ''}
          </li>
        ))}
      </ul>
    </CapabilityCard>
  );
}
