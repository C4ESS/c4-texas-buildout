# App intake form → field map (form_version app-1.0)

Multipart POST to the n8n webhook. Text fields below; files arrive as binary parts named `interval_file` (required), `bill_file` (optional), `site_docs` (optional, multiple).

| Section | Field name | Values |
|---|---|---|
| meta | reference, submitted_at, source, form_version, file_report (JSON from the browser check: rows, cadenceMin, spanDays, start, end, missingPct, gaps, readingColumn) | |
| 01 | name*, company, email*, phone | |
| 02 | customer_name, customer_company, customer_email, customer_phone | |
| 03 | project_name*, street*, city*, state*, zip*, utility, facility_type, utility_service, service_voltage, equipment_location | Studio 1.12.1 option text |
| 04 | objective* | power-quality · peak-shaving · backup · tou · solar-storage · grid-services |
| 04 | also | comma list of: power-quality, harmonics, peak-shaving, backup, tou, ev, microgrid, demand-response, incentives |
| 04 PQ | pq_protect (Whole site / A protected panel / Don't know yet), pq_protect_kw, pq_largest_motor, pq_vfd_count, pq_survey (Already done / Not yet) | shown when power-quality or harmonics is selected |
| 04 backup | backup_hours, backup_treatment, backup_scope, critical_loads (comma list), backup_kw, backup_largest_motor_hp, motor_start, starts_under_load (comma list) | shown when backup is selected |
| 04 other | generator, generator_kw (microgrid) · ev_chargers, ev_kw (ev) · existing_solar, existing_solar_kw, existing_solar_year · new_solar, solar_mount | |
| 05 | building_sqft, avg_monthly_bill, peak_demand_kw, monthly_kwh, operating_hours | |
| 06 | attaching, feoc, dr_identify | |
| 07 | project_specifics*, timeline, budget_range | |
| consent | consent = on | required |

Engine rules carried from the thesis rev 11: the primary objective sets the inverter kW (protected kVA when power quality is primary; billing demand when peak shaving is primary); every "also" item adds kWh behind the same inverter; power quality anywhere adds the one-week survey as line one and marks the proposal *Provisional until the one-week survey* when `pq_survey = Not yet`.

## Setup checklist
1. Import `c4_app_intake_workflow.json` into the Studio n8n. Attach the Fastmail SMTP credential (SMTP smtp.fastmail.com:465, app password for projects@) to the four email nodes.
2. In "Run Studio intake", set the URL of the new dedicated Studio webhook (POST, multipart: `intake` JSON + `interval_file`). Studio should answer with `proposal_docx` and `proposal_pdf` as binary, or call back.
3. Activate the workflow, copy the **production** webhook URL of "Intake form (webhook)", and paste it into `WEBHOOK_URL` at the top of `intake.html`. Until then the form runs in demo mode and sends nothing.
4. Retention (90 days, as promised on the form):
   - Set `INTAKE_STORE` in the n8n environment to a private folder (self-hosted) or swap the store/purge nodes for S3 or Drive nodes. The intake workflow writes each upload under `INTAKE_STORE/<reference>/`.
   - Import `c4_intake_retention_purge.json` (daily; deletes files older than 90 days and emails a one-line log to projects@).
   - Also prune n8n execution data so the binary copies inside executions do not outlive the files: `EXECUTIONS_DATA_PRUNE=true`, `EXECUTIONS_DATA_MAX_AGE=2160` (hours = 90 days).
   - Email copies: the approval email to projects@ carries the interval file as an attachment; either stop attaching it (link to the store instead) or add a Fastmail rule that deletes "Intake C4A-*" messages after 90 days. The proposal itself is kept; only the customer's interval data and documents are purged.
5. Test with a real Smart Meter Texas CSV end to end before "merge".
