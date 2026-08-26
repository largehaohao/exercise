package billing

import (
	"time"
	_ "time/tzdata"
)

func Plans() []Plan {
	return []Plan{{ID: "monthly", Name: "月会员", Amount: 1000, Currency: "CNY", Months: 1}, {ID: "yearly", Name: "年会员", Amount: 20000, Currency: "CNY", Months: 12}}
}
func Extend(base time.Time, months int) time.Time {
	loc, _ := time.LoadLocation("Asia/Shanghai")
	base = base.In(loc)
	first := time.Date(base.Year(), base.Month()+time.Month(months), 1, base.Hour(), base.Minute(), base.Second(), base.Nanosecond(), loc)
	day := min(base.Day(), first.AddDate(0, 1, -1).Day())
	return time.Date(first.Year(), first.Month(), day, base.Hour(), base.Minute(), base.Second(), base.Nanosecond(), loc)
}
