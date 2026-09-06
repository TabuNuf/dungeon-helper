// Every world-state path this module touches, in one place. This file is
// the fastest answer to "what does the clock actually own," and it is the
// one to read first when coming back to this module cold -- index.js is
// policy, this is the data interface.
//
// Only gameTime, running and speedMultiplier are inputs. The calendar
// triple (year/monthIndex/day) is cached rather than derived by every
// caller from a raw millisecond count: it changes exactly once, right at a
// UTC day boundary, and the server plus both clients agreeing on "what day
// it is" from one value beats three independent new Date(gameTime) calls on
// three different schedules that could disagree at the margins.
const TIME = {
  gameTime: 'environment.time.gameTime',
  running: 'environment.time.running',
  speedMultiplier: 'environment.time.speedMultiplier',
  year: 'environment.time.year',
  monthIndex: 'environment.time.monthIndex',
  day: 'environment.time.day'
};

module.exports = { TIME };
