import Foundation
import EventKit

struct Pins: Codable {
    let google, cloud, target: String
    let ids: [String]
}
let path = URL(fileURLWithPath: "booking/local/personal.json")
func stop(_ code: String) -> Never {
    print("{\"error\":\"\(code)\"}")
    exit(0)
}
struct Snapshot {
    let db: EKEventStore
    let calendars: [EKCalendar]
    init() throws {
        let pins = try JSONDecoder().decode(Pins.self, from:Data(contentsOf:path))
        let store = EKEventStore()
        store.refreshSourcesIfNecessary()
        let all = store.calendars(for:.event).filter {
            $0.source.sourceIdentifier == pins.google || $0.source.sourceIdentifier == pins.cloud
        }
        guard all.map(\.calendarIdentifier).sorted() == pins.ids,
              all.contains(where: { $0.source.sourceIdentifier == pins.cloud }),
              let primary = all.first(where: { $0.calendarIdentifier == pins.target }),
              primary.source.sourceIdentifier == pins.google,
              primary.source.title.contains("Google") else { stop("configuration") }
        db = store
        calendars = all
    }
    func free(_ starts: [Date]) -> [Date] {
        guard let first = starts.first, let last = starts.last else { return [] }
        let query = db.predicateForEvents(withStart:first, end:last.addingTimeInterval(1800), calendars:calendars)
        return available(starts, events:db.events(matching:query).map { Interval(startDate:$0.startDate,endDate:$0.endDate,status:$0.status,availability:$0.availability) }, now:Date())
    }
}
struct Interval {
    var startDate, endDate: Date
    var status: EKEventStatus
    var availability: EKEventAvailability
}
func available(_ starts:[Date], events:[Interval], now:Date) -> [Date] {
    let busy = events.filter { $0.status != .canceled && $0.availability != .free }
    return starts.filter { start in
        start > now && !busy.contains { $0.startDate < start.addingTimeInterval(1800) && $0.endDate > start }
    }
}
// In-memory events only. No account access or saves required.
func testOverlap() {
    let base = Date(timeIntervalSince1970:1800000000)
    let starts = (0...3).map { base.addingTimeInterval(Double($0 * 1800)) }
    var event = Interval(startDate:starts[1],endDate:starts[2],status:.confirmed,availability:.busy)
    precondition(available(starts, events:[event], now:base) == [starts[2],starts[3]])
    event.startDate = base.addingTimeInterval(1700)
    event.endDate = starts[2].addingTimeInterval(1)
    precondition(available(starts, events:[event], now:.distantPast) == [starts[3]])
    event.availability = .free
    precondition(available(starts, events:[event], now:.distantPast) == starts)
    event.availability = .busy
    event.status = .canceled
    precondition(available(starts, events:[event], now:.distantPast) == starts)
    print("Overlap checks passed")
}
func run() async throws {
    let args = CommandLine.arguments
    guard args.count >= 2 else { stop("invalid") }
    if args[1] == "self-test" { testOverlap(); return }
    guard args.count == 3, args[1] == "week", let zone = TimeZone(secondsFromGMT:0) else { stop("invalid") }
    guard EKEventStore.authorizationStatus(for:.event) == .fullAccess else { stop("permission") }
    let fmt = DateFormatter()
    fmt.locale = Locale(identifier:"en_US_POSIX")
    fmt.timeZone = zone
    fmt.dateFormat = "yyyy-MM-dd HH:mm"
    let text = args[2] + " 09:00"
    guard let day = fmt.date(from:text), fmt.string(from:day) == text,
          (-86400.0...56*86400.0).contains(day.timeIntervalSinceNow) else { stop("invalid") }
    let slots = (0..<35).map { day.addingTimeInterval(Double($0 * 900)) }
    if args[1] == "week" {
        var calendar = Calendar(identifier:.gregorian)
        calendar.timeZone = zone
        guard calendar.component(.weekday, from:day) == 2 else { stop("invalid") }
        let horizon = Date().addingTimeInterval(56*86400)
        let starts = (0..<5).flatMap { offset in
            slots.compactMap { calendar.date(byAdding:.day, value:offset, to:$0) }
        }.filter { $0 <= horizon }
        let free = try Snapshot().free(starts).map { Int($0.timeIntervalSince1970) }
        print("{\"slots\":\(free)}")
        return
    }
}
do { try await run() } catch { stop("configuration") }
