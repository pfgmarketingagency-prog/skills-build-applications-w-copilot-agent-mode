import mongoose from 'mongoose';
import { Activity, Team, User, Workout } from '../models/index.js';

function httpError(status: number, message: string) {
  return Object.assign(new Error(message), { status });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export async function listActivities() {
  return Activity.find().lean();
}

export async function createActivity(input: unknown) {
  if (!isRecord(input)) throw httpError(400, 'Activity input is required');

  const { userId, teamId, type, minutes } = input;
  if (
    typeof userId !== 'string'
    || typeof teamId !== 'string'
    || typeof type !== 'string'
    || type.trim().length === 0
    || typeof minutes !== 'number'
    || !Number.isFinite(minutes)
    || minutes < 1
  ) {
    throw httpError(400, 'Valid userId, teamId, type, and minutes are required');
  }
  if (!mongoose.isValidObjectId(userId) || !mongoose.isValidObjectId(teamId)) {
    throw httpError(400, 'A valid userId and teamId are required');
  }

  const [user, team] = await Promise.all([
    User.findById(userId).select('_id').lean(),
    Team.findById(teamId).select('_id').lean(),
  ]);
  if (!user) throw httpError(404, 'User not found');
  if (!team) throw httpError(404, 'Team not found');

  const activity = await Activity.create({
    user: user._id,
    team: team._id,
    type: type.trim(),
    minutes,
    points: minutes,
    occurredAt: new Date(),
  });
  return activity.toObject();
}

export async function listTeams() {
  return Team.find().lean();
}

// Serialize roster changes in this single-process lab API.
let rosterQueue = Promise.resolve();
export function createTeam(input: unknown) {
  const result = rosterQueue.then(() => createTeamSequentially(input));
  rosterQueue = result.then(() => undefined, () => undefined);
  return result;
}

async function createTeamSequentially(input: unknown) {
  if (!isRecord(input)) throw httpError(400, 'Team input is required');

  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const mascot = typeof input.mascot === 'string' ? input.mascot.trim() : '';
  if (!name) throw httpError(400, 'Team name is required');
  if (!mascot) throw httpError(400, 'Team mascot is required');

  let memberIds: mongoose.Types.ObjectId[] = [];
  if (input.members !== undefined) {
    if (!Array.isArray(input.members)) throw httpError(400, 'Team members must be an array');
    if (input.members.some((member) => typeof member !== 'string' || !mongoose.isValidObjectId(member))) {
      throw httpError(400, 'Team members must contain valid user IDs');
    }
    memberIds = Array.from(new Set(input.members.map((member: string) => member.toLowerCase())),
      (id) => new mongoose.Types.ObjectId(id));

    const memberCount = await User.countDocuments({ _id: { $in: memberIds } });
    if (memberCount !== memberIds.length) throw httpError(404, 'One or more team members were not found');
  }

  try {
    const team = await Team.create({ name, mascot, members: memberIds });
    if (memberIds.length > 0) {
      await Promise.all([
        User.updateMany({ _id: { $in: memberIds } }, { $set: { team: team._id } }),
        Team.updateMany(
          { _id: { $ne: team._id }, members: { $in: memberIds } },
          { $pull: { members: { $in: memberIds } } },
        ),
      ]);
    }
    return team.toObject();
  } catch (error) {
    if (error instanceof mongoose.Error.ValidationError) throw httpError(400, error.message);
    if (isRecord(error) && error.code === 11000) throw httpError(400, 'A team with that name already exists');
    throw error;
  }
}

export async function getLeaderboard() {
  const totals = await Activity.aggregate([
    { $group: { _id: '$team', totalPoints: { $sum: '$points' } } },
  ]);
  if (totals.length === 0) return [];

  const teamIds = totals.map((entry: { _id: mongoose.Types.ObjectId }) => entry._id);
  const teams = await Team.find({ _id: { $in: teamIds } }).lean();
  const teamNames = new Map(
    teams.map((team) => [team._id.toString(), team.name]),
  );

  return totals
    .filter((entry) => entry._id != null && teamNames.has(entry._id.toString()))
    .map((entry: { _id: mongoose.Types.ObjectId; totalPoints: number }) => ({
      teamName: teamNames.get(entry._id.toString()) ?? 'Unknown team',
      totalPoints: entry.totalPoints,
    }))
    .sort((a: { teamName: string; totalPoints: number }, b: { teamName: string; totalPoints: number }) =>
      b.totalPoints - a.totalPoints || a.teamName.localeCompare(b.teamName),
    )
    .map((entry: { teamName: string; totalPoints: number }, index: number) => ({
      ...entry,
      rank: index + 1,
    }));
}

export async function suggestWorkouts(userEmail: string) {
  const email = userEmail.trim().toLowerCase();
  if (!email) throw httpError(400, 'A user email is required');

  const user = await User.findOne({ email }).lean();
  if (!user) throw httpError(404, 'User not found');

  const recentActivities = await Activity.find({ user: user._id })
    .sort({ occurredAt: -1 })
    .limit(5)
    .lean();

  const recentFocus = recentActivities.find((activity) =>
    typeof activity.type === 'string' && activity.type.trim().length > 0,
  )?.type.trim().toLowerCase();
  const goal = typeof user.fitnessGoal === 'string' ? user.fitnessGoal.trim().toLowerCase() : '';
  const aliases = new Map<string, string[]>([
    ['endurance', ['run', 'walk', 'cycle']],
    ['run', ['endurance']], ['walk', ['endurance']], ['cycle', ['endurance']],
  ]);
  const matches = (criterion: string, focus: string) =>
    Boolean(criterion) && (criterion === focus || !!aliases.get(criterion)?.includes(focus));

  const workouts = await Workout.find().lean();
  const candidates = workouts.map((workout) => {
    const focus = workout.focus.trim().toLowerCase();
    const byGoal = matches(goal, focus);
    const byActivity = matches(recentFocus ?? '', focus);
    const score = (byGoal ? (focus === goal ? 4 : 2) : 0) + (byActivity ? 1 : 0);
    return { workout, byGoal, byActivity, score };
  });
  const best = candidates.sort((a, b) => b.score - a.score)[0];
  if (!best?.score) return [];
  const matching = best.workout;
  const reason = best.byActivity
    ? `Matches your recent ${recentFocus} activity${best.byGoal ? ` and ${goal} goal` : ''}.`
    : `Matches your ${goal} fitness goal.`;

  return [{ ...matching, reason }];
}

export { User };
