/** Localized activity labels and sleep comparisons. */
const brandName = 'SleepBuddy'
export const zh = {
  brandName,
  title: '工作统计', range: '统计周期', today: '今天', week: '近 7 天', month: '近 30 天', refresh: '刷新统计',
  loading: '正在整理工作记录…', failed: '无法读取工作记录，请稍后重试。', retry: '重试', partial: '有 {count} 个会话暂时无法读取，未计入本次统计。',
  empty: '还没有工作记录，先聊聊你想做的事吧。', noTasks: '这段时间还没有完成的任务',
  saved: '预计省下的时间', hour: '小时', minute: '分钟', time: '{h} 小时 {m} 分钟', hours: '{h} 小时', minutes: '{m} 分钟',
  await: '完成第一项任务，看看能多睡多久', zero: '再攒一点时间，就能多睡一会儿',
  short: '够闭上眼睛，歇一小会儿', whole: '够睡一整晚', nights: '够睡 {count} 个整觉', lunch: '够睡一次午觉', lunches: '够睡 {count} 次午觉', nap: '够打个盹', naps: '够打 {count} 个盹',
  snooze: '{sleep}，还能赖床 {time}', extra: '{sleep}，还能再睡 {time}',
  chats: '活跃会话', sends: '你发的消息', done: '完成任务', sleep: '大睡模式', chatUnit: '个', sendUnit: '条', taskUnit: '项', sleepUnit: '次',
  code: '代码开发', research: '调研分析', writing: '文档写作', data: '数据处理', other: '其他', categories: '做了哪些事', total: '共 {count} 项', items: '{count} 项',
  typeInfo: '{name} · 预计省下 {time}', workTime: '大睡模式累计工作 {time}',
  headlineDay: '今日完成的任务', headlineWeek: '每天完成的任务', headlineMonth: '每 5 天完成的任务', dawn: '凌晨', morning: '上午', afternoon: '下午', evening: '晚上',
  average: '日均完成 {avg} 项 · 单日最多 {peak} 项', dayInfo: '{date} 完成 {count} 项 · 预计省下 {time}', dayTotal: '今天共完成 {count} 项',
}
/** Key domain of the SleepBuddy work page. */
export type ReportKey = keyof typeof zh
/** English fallback for locales without a SleepBuddy-specific dictionary. */
export const en: Record<ReportKey, string> = {
  brandName,
  title: 'Work statistics', range: 'Period', today: 'Today', week: 'Last 7 days', month: 'Last 30 days', refresh: 'Refresh statistics',
  loading: 'Loading work history…', failed: 'Could not load work history.', retry: 'Retry', partial: '{count} unavailable conversations were excluded.',
  empty: 'Start a conversation to see your work here.', noTasks: 'No completed tasks in this period',
  saved: 'Estimated time saved', hour: 'h', minute: 'min', time: '{h} h {m} min', hours: '{h} h', minutes: '{m} min',
  await: 'Finish a task to see how much sleep you could get', zero: 'A little more time and you can take a nap',
  short: 'Enough for a quick break', whole: 'Enough for a full night of sleep', nights: 'Enough for {count} nights of sleep', lunch: 'Enough for an afternoon nap', lunches: 'Enough for {count} afternoon naps', nap: 'Enough for a power nap', naps: 'Enough for {count} power naps',
  snooze: '{sleep}, plus {time} to snooze', extra: '{sleep}, plus another {time}',
  chats: 'Active chats', sends: 'Your messages', done: 'Tasks completed', sleep: 'Sleep mode', chatUnit: '', sendUnit: '', taskUnit: '', sleepUnit: 'runs',
  code: 'Coding', research: 'Research', writing: 'Writing', data: 'Data', other: 'Other', categories: 'Work by type', total: '{count} total', items: '{count}',
  typeInfo: '{name} · {time} saved', workTime: 'Sleep mode ran for {time}',
  headlineDay: 'Tasks today', headlineWeek: 'Daily completions', headlineMonth: 'Tasks per 5 days', dawn: 'Night', morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening',
  average: 'Daily average {avg} · Daily high {peak}', dayInfo: '{date} · {count} completed · {time} saved', dayTotal: '{count} completed today',
}
