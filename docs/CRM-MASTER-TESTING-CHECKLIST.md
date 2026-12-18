# CRM Master Testing Checklist

This checklist tracks the end-to-end verification, integration, and regression testing for the School Admission CRM modules.

**Status Legend:**

- `[PASS]` Verified working with automated tests and/or verified live behavior
- `[NOT TESTED]` Implemented; awaiting end-to-end or live integration test
- `[FAIL]` Defect identified; fix required
- `[DEFERRED]` Planned for future phase

---

## 1. Authentication & Role-Based Access Control (RBAC)

- [PASS] JWT authentication with secure token exchange
- [PASS] Password hashing via bcrypt with salt
- [PASS] Role enforcement guards (`SUPER_ADMIN`, `ADMIN`, `EMPLOYEE`)
- [PASS] Cross-role data isolation (employees cannot query other employee records)
- [PASS] Inactive user access rejection

## 2. Employee Management

- [PASS] Admin creation of employee accounts
- [PASS] Employee listing with role and status filtering
- [PASS] Employee soft-deactivation (deactivated users cannot authenticate)
- [PASS] Employee update with validation

## 3. School Management & Allocation

- [PASS] School creation with unique code and address details
- [PASS] Native MongoDB text search on school name, city, and contact person
- [PASS] Single active allocation invariant per school
- [PASS] Deallocation and re-allocation history tracking
- [PASS] Employees restricted to their actively allocated schools

## 4. Leads & Contact Management

- [PASS] Lead creation associated with school
- [PASS] Lead listing filtered by allocated school for employees
- [PASS] Status tracking and updates (ACTIVE, INACTIVE)
- [PASS] Soft deletion of leads

## 5. Call Activities & Sequencing

- [PASS] Deterministic sequential numbering per lead (`Call 1`, `Call 2`, `Call 3`...)
- [PASS] Unique compound index `(leadId, callNumber)` preventing duplicate call numbers
- [PASS] Concurrency-safe call creation with retry/atomic handling
- [PASS] Outcomes supported: `NOT_RECEIVED`, `NOT_INTERESTED`, `INTERESTED`
- [PASS] `NOT_INTERESTED` requires reason and note
- [PASS] Historical call activities are immutable

## 6. Employee & Admin Call Performance Dashboard

- [PASS] IST date range calculations for today, this week, this month
- [PASS] Employee self-performance metrics (total calls, breakdown by outcome)
- [PASS] Employee prevented from reading other employees' stats via param tampering
- [PASS] Admin team overview aggregation across all active employees

## 7. Meetings & Discussions Management

- [PASS] Schedule meeting for allocated lead with date, time, location, purpose
- [PASS] Meeting status workflow: `SCHEDULED`, `COMPLETED`, `POSTPONED`, `CANCELLED`, `NO_SHOW`
- [PASS] Postponed meeting rescheduling requiring new date and time
- [PASS] Closed meetings (`COMPLETED`, `CANCELLED`, `NO_SHOW`) immutable to updates
- [PASS] Optional follow-up creation upon marking meeting `COMPLETED`
- [PASS] Duplicate follow-up prevention on re-submitted meeting completion

## 8. Home Visits Management

- [PASS] Schedule home visit for allocated lead with date, address, and purpose
- [PASS] Home visit status workflow: `SCHEDULED`, `COMPLETED`, `CANCELLED`
- [PASS] Closed home visits immutable to updates
- [PASS] Optional follow-up creation upon marking home visit `COMPLETED`
- [PASS] Duplicate follow-up prevention on re-submitted home visit completion
- [PASS] Role-scoped summary and query metrics

## 9. College Visits Management

- [PASS] Schedule college visit for allocated lead with college name, address, date, purpose
- [PASS] Ownership derived from authenticated user for employees; admin can assign
- [PASS] College visit status workflow: `SCHEDULED`, `COMPLETED`, `CANCELLED`
- [PASS] Closed college visits immutable to updates
- [PASS] Optional follow-up creation upon marking college visit `COMPLETED`
- [PASS] Duplicate follow-up prevention on re-submitted college visit completion

## 10. Follow-up Workflow Integration (Phase 12)

- [PASS] FollowUp schema extended with `homeVisitId` and `collegeVisitId`
- [PASS] Schema pre-validation requiring at least one activity source (`callActivityId | meetingId | homeVisitId | collegeVisitId`)
- [PASS] Query filtering on `FollowUpsService.findAll` by activity IDs (`meetingId`, `homeVisitId`, `collegeVisitId`, `callActivityId`)
- [PASS] Follow-up creation after completing activities is strictly OPTIONAL (never forced)
- [PASS] Activities can complete without creating a follow-up
- [PASS] Duplicate prevention prevents repeated follow-up generation for same activity
- [PASS] UI: Meetings detail panel optional follow-up inputs on completion
- [PASS] UI: Home Visits detail panel optional follow-up inputs on completion
- [PASS] UI: College Visits detail panel optional follow-up inputs on completion
- [PASS] UI: FollowUps page source label shows correct activity type (`Home Visit`, `College Visit`, `Meeting`, `Call`)

## 11. Application Management (Phase 13)

- [PASS] Application schema with status workflow (`DRAFT`, `SUBMITTED`, `UNDER_REVIEW`, `APPROVED`, `REJECTED`, `WITHDRAWN`)
- [PASS] Enforce one initial application per lead via partial unique index (`isInitial: true`)
- [PASS] Concurrency-safe duplicate rejection at database level (E11000 caught as `ConflictException`)
- [PASS] Employee can create initial application for allocated school leads
- [PASS] Employee cannot create application without active school allocation
- [PASS] Manager (Admin / Super Admin) can create applications across all leads
- [PASS] Role-based status transitions: employees can only submit or withdraw their drafts; managers transition through review/decision
- [PASS] Second-application request workflow (`PENDING`, `APPROVED`, `REJECTED`)
- [PASS] Employee submits request for second application with justification (min 10 characters)
- [PASS] Second-application duplicate pending request prevention for the same lead
- [PASS] Manager approves second-application request: creates approved non-initial application and marks request `APPROVED`
- [PASS] Manager approval idempotent: skips second creation if request already processed
- [PASS] Manager rejects second-application request with optional decision note
- [PASS] Cross-role security: employees can only view their allocated leads' applications and requests
- [PASS] UI: Applications page with status tabs, filter bar, detail slide-out, initial application modal, request modal, and review controls
- [PASS] UI: Overview dashboard integration with applications metrics card and pending requests badge

## 12. Application Integrity and Cross-Role Verification (Phase 13.1)

### A. Unit & Mocked Integrity Tests

- [PASS] Unit: Initial application creation requires active employee school allocation
- [PASS] Unit: Rejection on non-existent or inactive Lead
- [PASS] Unit: Rejection of secondary initial application for the same Lead (`ConflictException`)
- [PASS] Unit: Database duplicate key error (`E11000`) cleanly translated to `ConflictException`
- [PASS] Unit: Ordinary application creation endpoint cannot create secondary application (`isInitial` always true)
- [PASS] Unit: DTO validation rejects client-supplied `isInitial` or `approvedRequestId` tampering
- [PASS] Unit: Employee status update restricted (cannot approve or reject; can only submit or withdraw drafts)
- [PASS] Unit: Manager permitted full lifecycle status transitions (`UNDER_REVIEW` → `APPROVED` / `REJECTED`)
- [PASS] Unit: Employee second-application request requires valid existing application belonging to lead
- [PASS] Unit: Employee second-application request enforces minimum 10-character reason justification
- [PASS] Unit: Secondary applications require manager-approved request (`approvedRequestId` set on created application)
- [PASS] Unit: Rejection of second request submission if pending request already exists for lead

### B. Concurrent & State-Conditioned Integration Tests

- [PASS] Concurrency: Partial unique index `{ leadId: 1, isInitial: 1 }` (`isInitial: true`) catches concurrent initial app races at DB level
- [PASS] Concurrency: Atomic conditional update (`findOneAndUpdate({ _id, status: PENDING })`) guarantees single winner on simultaneous approval requests
- [PASS] Concurrency: Idempotent retried approval does not create duplicate secondary application (`resultingApplicationId` guard)
- [PASS] Concurrency: Approval attempt on already-rejected request fails with `NotFoundException` (atomic status filter rejects)
- [PASS] Concurrency: Rejection attempt on already-approved request fails with `NotFoundException` (atomic status filter rejects)
- [PASS] Concurrency: Duplicate pending request guard (`findOne({ leadId, status: PENDING })`) prevents concurrent duplicate requests per lead

### C. Cross-Role Visibility & Access Control Tests

- [PASS] Cross-Role: Admin can create initial application for allocated Lead and assign to active employee
- [PASS] Cross-Role: Assigned employee can view admin-created application belonging to their allocated lead
- [PASS] Cross-Role: Unrelated employee cannot access or query another employee's application (`NotFoundException`)
- [PASS] Cross-Role: Admin approved second-application request creates secondary application assigned to requesting employee
- [PASS] Cross-Role: Requesting employee can view approved second request decision and resulting secondary application
- [PASS] Cross-Role: Unrelated employee cannot view or modify another employee's second request
- [PASS] Cross-Role: Employee cannot submit second request for leads outside active school allocations (`ForbiddenException`)
- [PASS] Cross-Role: Employee cannot approve or reject second-application requests (`ForbiddenException`)
- [PASS] Cross-Role: Admin and Super Admin can query organization-wide applications and requests

## 13. Admin Reports & Analytics (Phase 14)

### A. Report Calculations & Aggregation

- [PASS] Daily Calling Report: aggregates total calls, outcome breakdown (`NOT_RECEIVED`, `NOT_INTERESTED`, `INTERESTED`), unique leads contacted (`$addToSet: $leadId`), and follow-ups generated per date and employee
- [PASS] Employee Performance Report: combines calling activity, lead interactions, outcomes, generated follow-ups, meetings, home visits, college visits, and submitted/approved applications
- [PASS] School-wise Report: aggregates activities grouped directly by lead's `schoolId`, preventing double-counting across multiple employees allocated over time
- [PASS] Call Outcome Analytics: calculates aggregate counts, distribution percentages, daily IST trends, and employee comparisons
- [PASS] Follow-up Report: tracks total follow-ups, pending, completed, cancelled, overdue pending, and breakdown by activity source (`callActivityId`, `meetingId`, `homeVisitId`, `collegeVisitId`)
- [PASS] Meeting & Visit Reports: tracks scheduled, completed, cancelled, and overdue counts for Meetings, Home Visits, and College Visits
- [PASS] Application Report: aggregates status distribution (`DRAFT`, `SUBMITTED`, `UNDER_REVIEW`, `APPROVED`, `REJECTED`, `WITHDRAWN`), initial vs. secondary application totals, and second request counts (`PENDING`, `APPROVED`, `REJECTED`)
- [PASS] Native CSV Export: generates standard CSV format for all report types without third-party dependencies

### B. Timezone & Filtering Logic

- [PASS] Standardized IST (`+05:30`) date boundary calculations for presets: `today`, `yesterday`, `week`, `last7days`, `month`, `last30days`, `prev_month`
- [PASS] Custom date range validation requiring valid start and end dates with `startDate <= endDate`
- [PASS] Employee filtering: Admin/Super Admin can filter by any employee; regular Employees are strictly locked to their own ID (`employeeId` query parameter tampering rejected or overridden)
- [PASS] School filtering: Optional filtering by `schoolId` across applicable reports

### C. UI & User Experience

- [PASS] Interactive Reports page with tabbed views for all 7 reports
- [PASS] Period preset selector and custom date range picker
- [PASS] Role-aware filter controls: Employee dropdown hidden for regular employees, visible to Admins
- [PASS] Visual progress bars for call outcome distribution using native CSS
- [PASS] One-click CSV export button downloading filtered datasets via browser blob

## 14. Bulk Student Lead Import & Assignment (Phase 15)

### A. File Handling & Parsing

- [PASS] CSV file parsing with standard headers
- [PASS] Excel (.xlsx) file parsing with cell date and string conversion
- [PASS] Rejection of unsupported file extensions (e.g. .pdf)
- [PASS] Rejection of empty data files (header only or empty)
- [PASS] Detection of alternative column headings (e.g. "Mobile Number", "Entry Date", "School", "Address")
- [PASS] Maximum file size enforcement (5 MB limit)
- [PASS] Maximum row limit enforcement (2,000 rows max)
- [PASS] Downloadable Excel (.xlsx) and CSV template generation

### B. Student & Guardian Data Model

- [PASS] Backward-compatible Lead schema extension (`name` preserved for display/contact, optional `phone2`, `address`, `enquiryDate`, `referralName`, `classSection`, `importId`)
- [PASS] Student name preserved as lead name
- [PASS] Parent/guardian contact numbers preserved separately in `phone` (primary) and `phone2` (secondary)
- [PASS] Original Date of Entry, Home Address, Referral Student Name, and Class & Section stored
- [PASS] Existing manual lead creation and APIs continue operating without regression

### C. Duplicate Detection & Integrity

- [PASS] Indian mobile number normalization (10-digit extraction, leading 0, +91, 091 stripping, 6-9 leading digit validation)
- [PASS] Same normalized phone at same school flagged as duplicate
- [PASS] Same phone at different school permitted
- [PASS] Intra-file duplicate detection (duplicate numbers within the same uploaded file identified)
- [PASS] Phone 1 vs Phone 2 cross-field duplicate detection (Phone 2 colliding with Phone 1 at same school flagged)
- [PASS] Dedicated `GuardianPhone` collection with unique compound index `{ schoolId: 1, phone: 1 }` enforcing cross-field uniqueness across primary and secondary contacts

### D. School Mapping & Employee Assignment

- [PASS] Unmapped school names extracted from uploaded file
- [PASS] Manual school mapping UI with school search
- [PASS] Inactive school rejection
- [PASS] Optional assignment to active employees with validation against admin roles
- [PASS] Server-side validation of employee ID and existence

### E. Import Workflow, Safety & History

- [PASS] Preview phase is non-destructive (no lead records created)
- [PASS] Preview persistence across server restarts using `previewRowsJson`
- [PASS] Dedicated `expiresAt` TTL field (expireAfterSeconds: 0) for 30-minute expiration of unconfirmed previews
- [PASS] Permanent retention of completed and failed import history (`$unset: { expiresAt: 1 }`)
- [PASS] Replay protection: atomic status flip (`PENDING` -> `PROCESSING`) prevents duplicate confirmation
- [PASS] Initiator verification: prevents cross-user replay or unauthorized confirmation
- [PASS] Row-level error capture with downloadable CSV error report
- [PASS] Import history list and detail query with role-based access control

### F. UI & User Experience

- [PASS] Dedicated Bulk Import page with multi-step workflow (`upload` -> `mapping` -> `preview` -> `confirm` -> `result`)
- [PASS] Direct navigation link from Leads page
- [PASS] Summary cards showing Total, Valid, Invalid, and Duplicate counts
- [PASS] Paginated preview table with color-coded status badges and row issue descriptions
- [PASS] Import History slide-out modal with one-click error report downloads
- [PASS] Leads table and Call Panel enhanced to display secondary phone, class & section, and home address

## 15. Bulk Import Integrity & Security Audit (Phase 15.1)

### A. Cross-Field Duplicate Protection & Concurrency

- [PASS] Unit: Cross-field collision combination 1 — `phone` colliding with existing `phone` at same school rejected with `ConflictException`
- [PASS] Unit: Cross-field collision combination 2 — `phone` colliding with existing `phone2` at same school rejected with `ConflictException`
- [PASS] Unit: Cross-field collision combination 3 — `phone2` colliding with existing `phone` at same school rejected with `ConflictException`
- [PASS] Unit: Cross-field collision combination 4 — `phone2` colliding with existing `phone2` at same school rejected with `ConflictException`
- [PASS] Unit: Same phone number across two different schools permitted without collision
- [PASS] Unit: Multiple distinct phone numbers (`phone` and `phone2`) on single student permitted without self-collision
- [PASS] Unit: Duplicate key collision (`E11000`) on concurrent manual creation triggers compensating rollback deleting orphaned lead record
- [PASS] Unit: Lead update modifying phone synchronizes `GuardianPhone` collection (removes old numbers, claims new numbers)
- [PASS] Unit: Lead update colliding with another lead's phone/phone2 at same school rejected with `ConflictException`
- [PASS] Database: Dedicated `GuardianPhone` schema registered with unique compound index `{ schoolId: 1, phone: 1 }`
- [PASS] Database: Idempotent legacy lead sync in `LeadsService.onModuleInit()` populates `GuardianPhone` without corrupting legacy data

### B. Preview Persistence, TTL & Lifecycle Safety

- [PASS] Unit: Confirmation using `previewRowsJson` without re-uploading file buffer succeeds across server restarts
- [PASS] Unit: Confirmation attempt on expired preview document (`expiresAt < now`) rejected with `BadRequestException`
- [PASS] Unit: Confirmation unsets `expiresAt` upon completion, guaranteeing permanent retention of completed import history
- [PASS] Unit: Confirmation unsets `expiresAt` upon failure, guaranteeing permanent retention of failed import history
- [PASS] Unit: Partial batch failures record row-level error and roll back orphaned lead without corrupting successfully inserted rows

## 16. Duplicate Policy Correction & Import Integrity Hardening (Phase 15.2)

### A. Composite Duplicate Policy & Index Correction

- [PASS] Unit: Two different students sharing the same primary guardian phone at the same school — allowed (Rahul & Priya with phone 9876543210 at School A)
- [PASS] Unit: Same student name + same school + same primary phone — duplicate rejected with `ConflictException`
- [PASS] Unit: Same student name + same school but different primary phone — allowed
- [PASS] Unit: Same student name + same primary phone at another school — allowed
- [PASS] Unit: Primary phone appearing as another student's Phone No. 2 — does not create a false duplicate
- [PASS] Unit: Phone No. 2 updates do not affect primary-phone duplicate identity
- [PASS] Database: Schema index updated to `{ schoolId: 1, normalizedName: 1, phone: 1 }` (unique: true)
- [PASS] Migration: Safe drop of obsolete index `schoolId_1_phone_1` and non-destructive backfill in `LeadsService.onModuleInit()`

### B. Lifecycle Integrity & Recovery

- [PASS] Unit: Primary phone, student name, and school updates update composite identity and reject on collision
- [PASS] Unit: Lead deactivation / soft deletion removes duplicate identity so valid future enquiries are not blocked
- [PASS] Unit: Lead reactivation checks for collisions, rejects if conflict exists, restores identity if clean
- [PASS] Unit: Compensating rollback on concurrent manual lead creation race condition (11000 duplicate key caught)
- [PASS] Unit: Preview and confirmation enforce identical composite duplicate validation
- [PASS] Unit: Stale PROCESSING import recovery: recovers stranded processing sessions (>10 mins) and cleans up partial leads
- [PASS] Unit: Oversized preview protection: rejects payloads exceeding 8 MB document size limit
- [PASS] Unit: Catastrophic batch failure records `ImportStatus.FAILED` and unsets `expiresAt`, permanently retaining audit history

---

## Live Environment Verification

- [NOT TESTED] Live Atlas DB end-to-end follow-up creation from Home Visit completion
- [NOT TESTED] Live Atlas DB end-to-end follow-up creation from College Visit completion
- [NOT TESTED] Live Atlas DB end-to-end follow-up creation from Meeting completion
- [NOT TESTED] Live Atlas DB concurrent simultaneous initial application insertion race against MongoDB Atlas replica set
- [NOT TESTED] Live Atlas DB concurrent simultaneous request approval race against MongoDB Atlas replica set
- [NOT TESTED] Live Atlas DB report aggregation pipeline performance over large datasets (> 100k records)
- [NOT TESTED] Live browser CSV export download with large result sets
- [NOT TESTED] Live Atlas DB bulk import of 2,000-row XLSX file with concurrent inserts
- [NOT TESTED] Live Atlas DB compound index collision handling on simultaneous duplicate row imports
- [NOT TESTED] Live Atlas DB concurrent manual lead creation vs bulk import duplicate race condition against MongoDB replica set
- [NOT TESTED] Live MongoDB composite unique index `{ schoolId: 1, normalizedName: 1, phone: 1 }` enforcement under high concurrency
- [NOT TESTED] Live MongoDB TTL index daemon execution verification for 30-minute cleanup of orphaned unconfirmed previews
- [NOT TESTED] Live browser Excel file upload and download of row-level error CSV report
- [NOT TESTED] Electron desktop renderer cross-page navigation with active JWT token
