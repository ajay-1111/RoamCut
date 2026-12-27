// RoamCut. Author: Ajay Reddy Gopu
// Generated from supabase/migrations by `npm run gen:types`. Do not edit.
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      ai_usage: {
        Row: {
          user_id: string;
          day: string;
          used: number;
        };
        Insert: {
          user_id: string;
          day?: string;
          used?: number;
        };
        Update: {
          user_id?: string;
          day?: string;
          used?: number;
        };
        Relationships: [
          { foreignKeyName: 'ai_usage_user_id_fkey'; columns: ["user_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
        ];
      };
      audit_logs: {
        Row: {
          id: number;
          occurred_at: string;
          actor_id: string | null;
          action: string;
          table_name: string;
          record_id: string | null;
          old_data: Json | null;
          new_data: Json | null;
        };
        Insert: {
          id?: never;
          occurred_at?: string;
          actor_id?: string | null;
          action: string;
          table_name: string;
          record_id?: string | null;
          old_data?: Json | null;
          new_data?: Json | null;
        };
        Update: {
          id?: never;
          occurred_at?: string;
          actor_id?: string | null;
          action?: string;
          table_name?: string;
          record_id?: string | null;
          old_data?: Json | null;
          new_data?: Json | null;
        };
        Relationships: [
        ];
      };
      b2b_campaigns: {
        Row: {
          id: string;
          partner_id: string;
          venue_id: string | null;
          kind: Database['public']['Enums']['campaign_kind'];
          title: string;
          brief: string | null;
          terms: string | null;
          price_minor: number | null;
          discount_pct: number | null;
          budget_minor: number | null;
          currency: string;
          capacity: number | null;
          status: Database['public']['Enums']['campaign_status'];
          starts_at: string | null;
          ends_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          partner_id: string;
          venue_id?: string | null;
          kind: Database['public']['Enums']['campaign_kind'];
          title: string;
          brief?: string | null;
          terms?: string | null;
          price_minor?: number | null;
          discount_pct?: number | null;
          budget_minor?: number | null;
          currency?: string;
          capacity?: number | null;
          status?: Database['public']['Enums']['campaign_status'];
          starts_at?: string | null;
          ends_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          partner_id?: string;
          venue_id?: string | null;
          kind?: Database['public']['Enums']['campaign_kind'];
          title?: string;
          brief?: string | null;
          terms?: string | null;
          price_minor?: number | null;
          discount_pct?: number | null;
          budget_minor?: number | null;
          currency?: string;
          capacity?: number | null;
          status?: Database['public']['Enums']['campaign_status'];
          starts_at?: string | null;
          ends_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          { foreignKeyName: 'b2b_campaigns_partner_id_fkey'; columns: ["partner_id"]; isOneToOne: false; referencedRelation: 'b2b_partners'; referencedColumns: ["id"] },
          { foreignKeyName: 'b2b_campaigns_venue_id_fkey'; columns: ["venue_id"]; isOneToOne: false; referencedRelation: 'b2b_venues'; referencedColumns: ["id"] },
        ];
      };
      b2b_partners: {
        Row: {
          id: string;
          owner_id: string;
          business_name: string;
          contact_email: string;
          verification: Database['public']['Enums']['verification_status'];
          stripe_connect_account_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          owner_id?: string;
          business_name: string;
          contact_email: string;
          verification?: Database['public']['Enums']['verification_status'];
          stripe_connect_account_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          business_name?: string;
          contact_email?: string;
          verification?: Database['public']['Enums']['verification_status'];
          stripe_connect_account_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          { foreignKeyName: 'b2b_partners_owner_id_fkey'; columns: ["owner_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
        ];
      };
      b2b_venues: {
        Row: {
          id: string;
          partner_id: string;
          spot_id: string;
          verification: Database['public']['Enums']['verification_status'];
          created_at: string;
        };
        Insert: {
          id?: string;
          partner_id: string;
          spot_id: string;
          verification?: Database['public']['Enums']['verification_status'];
          created_at?: string;
        };
        Update: {
          id?: string;
          partner_id?: string;
          spot_id?: string;
          verification?: Database['public']['Enums']['verification_status'];
          created_at?: string;
        };
        Relationships: [
          { foreignKeyName: 'b2b_venues_partner_id_fkey'; columns: ["partner_id"]; isOneToOne: false; referencedRelation: 'b2b_partners'; referencedColumns: ["id"] },
          { foreignKeyName: 'b2b_venues_spot_id_fkey'; columns: ["spot_id"]; isOneToOne: false; referencedRelation: 'spots'; referencedColumns: ["id"] },
        ];
      };
      content_items: {
        Row: {
          id: string;
          author_id: string;
          spot_id: string | null;
          title: string | null;
          ai_script: Json | null;
          ai_model: string | null;
          grounding_sources: Json;
          video_key: string | null;
          video_metadata: Json;
          visibility: Database['public']['Enums']['content_visibility'];
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          author_id?: string;
          spot_id?: string | null;
          title?: string | null;
          ai_script?: Json | null;
          ai_model?: string | null;
          grounding_sources?: Json;
          video_key?: string | null;
          video_metadata?: Json;
          visibility?: Database['public']['Enums']['content_visibility'];
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          author_id?: string;
          spot_id?: string | null;
          title?: string | null;
          ai_script?: Json | null;
          ai_model?: string | null;
          grounding_sources?: Json;
          video_key?: string | null;
          video_metadata?: Json;
          visibility?: Database['public']['Enums']['content_visibility'];
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          { foreignKeyName: 'content_items_author_id_fkey'; columns: ["author_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
          { foreignKeyName: 'content_items_spot_id_fkey'; columns: ["spot_id"]; isOneToOne: false; referencedRelation: 'spots'; referencedColumns: ["id"] },
        ];
      };
      employee_pii: {
        Row: {
          employee_id: string;
          national_id_enc: string | null;
          bank_sort_enc: string | null;
          bank_account_enc: string | null;
          updated_at: string;
        };
        Insert: {
          employee_id: string;
          national_id_enc?: string | null;
          bank_sort_enc?: string | null;
          bank_account_enc?: string | null;
          updated_at?: string;
        };
        Update: {
          employee_id?: string;
          national_id_enc?: string | null;
          bank_sort_enc?: string | null;
          bank_account_enc?: string | null;
          updated_at?: string;
        };
        Relationships: [
          { foreignKeyName: 'employee_pii_employee_id_fkey'; columns: ["employee_id"]; isOneToOne: false; referencedRelation: 'employees'; referencedColumns: ["id"] },
        ];
      };
      employees: {
        Row: {
          id: string;
          profile_id: string | null;
          employee_number: string;
          full_name: string;
          work_email: string;
          job_title: string;
          manager_id: string | null;
          pay_basis: Database['public']['Enums']['pay_basis'];
          annual_salary_minor: number | null;
          hourly_rate_minor: number | null;
          currency: string;
          tax_code: string | null;
          status: Database['public']['Enums']['employment_status'];
          started_on: string;
          ended_on: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          profile_id?: string | null;
          employee_number: string;
          full_name: string;
          work_email: string;
          job_title: string;
          manager_id?: string | null;
          pay_basis: Database['public']['Enums']['pay_basis'];
          annual_salary_minor?: number | null;
          hourly_rate_minor?: number | null;
          currency?: string;
          tax_code?: string | null;
          status?: Database['public']['Enums']['employment_status'];
          started_on: string;
          ended_on?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          profile_id?: string | null;
          employee_number?: string;
          full_name?: string;
          work_email?: string;
          job_title?: string;
          manager_id?: string | null;
          pay_basis?: Database['public']['Enums']['pay_basis'];
          annual_salary_minor?: number | null;
          hourly_rate_minor?: number | null;
          currency?: string;
          tax_code?: string | null;
          status?: Database['public']['Enums']['employment_status'];
          started_on?: string;
          ended_on?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          { foreignKeyName: 'employees_manager_id_fkey'; columns: ["manager_id"]; isOneToOne: false; referencedRelation: 'employees'; referencedColumns: ["id"] },
          { foreignKeyName: 'employees_profile_id_fkey'; columns: ["profile_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
        ];
      };
      family_codes: {
        Row: {
          code_hash: string;
          guardian_id: string;
          expires_at: string;
          used_at: string | null;
        };
        Insert: {
          code_hash: string;
          guardian_id: string;
          expires_at?: string;
          used_at?: string | null;
        };
        Update: {
          code_hash?: string;
          guardian_id?: string;
          expires_at?: string;
          used_at?: string | null;
        };
        Relationships: [
          { foreignKeyName: 'family_codes_guardian_id_fkey'; columns: ["guardian_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
        ];
      };
      family_controls: {
        Row: {
          child_id: string;
          camera_location: boolean;
          save_clips: boolean;
          trip_outfits: boolean;
          updated_at: string;
        };
        Insert: {
          child_id: string;
          camera_location?: boolean;
          save_clips?: boolean;
          trip_outfits?: boolean;
          updated_at?: string;
        };
        Update: {
          child_id?: string;
          camera_location?: boolean;
          save_clips?: boolean;
          trip_outfits?: boolean;
          updated_at?: string;
        };
        Relationships: [
          { foreignKeyName: 'family_controls_child_id_fkey'; columns: ["child_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
        ];
      };
      incident_affected_users: {
        Row: {
          incident_id: string;
          user_id: string;
        };
        Insert: {
          incident_id: string;
          user_id: string;
        };
        Update: {
          incident_id?: string;
          user_id?: string;
        };
        Relationships: [
          { foreignKeyName: 'incident_affected_users_incident_id_fkey'; columns: ["incident_id"]; isOneToOne: false; referencedRelation: 'incidents'; referencedColumns: ["id"] },
          { foreignKeyName: 'incident_affected_users_user_id_fkey'; columns: ["user_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
        ];
      };
      incident_updates: {
        Row: {
          id: string;
          incident_id: string;
          author_id: string | null;
          body: string;
          new_status: Database['public']['Enums']['incident_status'] | null;
          is_internal: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          incident_id: string;
          author_id?: string | null;
          body: string;
          new_status?: Database['public']['Enums']['incident_status'] | null;
          is_internal?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          incident_id?: string;
          author_id?: string | null;
          body?: string;
          new_status?: Database['public']['Enums']['incident_status'] | null;
          is_internal?: boolean;
          created_at?: string;
        };
        Relationships: [
          { foreignKeyName: 'incident_updates_author_id_fkey'; columns: ["author_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
          { foreignKeyName: 'incident_updates_incident_id_fkey'; columns: ["incident_id"]; isOneToOne: false; referencedRelation: 'incidents'; referencedColumns: ["id"] },
        ];
      };
      incidents: {
        Row: {
          id: string;
          reference: number;
          reporter_id: string | null;
          category: Database['public']['Enums']['incident_category'];
          title: string;
          description: string | null;
          severity: Database['public']['Enums']['incident_severity'];
          status: Database['public']['Enums']['incident_status'];
          assignee_id: string | null;
          root_cause: string | null;
          sla_due_at: string | null;
          resolved_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          reference?: never;
          reporter_id?: string | null;
          category: Database['public']['Enums']['incident_category'];
          title: string;
          description?: string | null;
          severity?: Database['public']['Enums']['incident_severity'];
          status?: Database['public']['Enums']['incident_status'];
          assignee_id?: string | null;
          root_cause?: string | null;
          sla_due_at?: string | null;
          resolved_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          reference?: never;
          reporter_id?: string | null;
          category?: Database['public']['Enums']['incident_category'];
          title?: string;
          description?: string | null;
          severity?: Database['public']['Enums']['incident_severity'];
          status?: Database['public']['Enums']['incident_status'];
          assignee_id?: string | null;
          root_cause?: string | null;
          sla_due_at?: string | null;
          resolved_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          { foreignKeyName: 'incidents_assignee_id_fkey'; columns: ["assignee_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
          { foreignKeyName: 'incidents_reporter_id_fkey'; columns: ["reporter_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
        ];
      };
      notification_deliveries: {
        Row: {
          id: string;
          notification_id: string;
          channel: Database['public']['Enums']['notification_channel'];
          status: Database['public']['Enums']['delivery_status'];
          provider_id: string | null;
          error: string | null;
          updated_at: string;
        };
        Insert: {
          id?: string;
          notification_id: string;
          channel: Database['public']['Enums']['notification_channel'];
          status?: Database['public']['Enums']['delivery_status'];
          provider_id?: string | null;
          error?: string | null;
          updated_at?: string;
        };
        Update: {
          id?: string;
          notification_id?: string;
          channel?: Database['public']['Enums']['notification_channel'];
          status?: Database['public']['Enums']['delivery_status'];
          provider_id?: string | null;
          error?: string | null;
          updated_at?: string;
        };
        Relationships: [
          { foreignKeyName: 'notification_deliveries_notification_id_fkey'; columns: ["notification_id"]; isOneToOne: false; referencedRelation: 'notifications'; referencedColumns: ["id"] },
        ];
      };
      notifications: {
        Row: {
          id: string;
          user_id: string;
          incident_id: string | null;
          payslip_id: string | null;
          title: string;
          body: string;
          data: Json;
          channels: Database['public']['Enums']['notification_channel'][];
          requires_acknowledgement: boolean;
          read_at: string | null;
          acknowledged_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          incident_id?: string | null;
          payslip_id?: string | null;
          title: string;
          body: string;
          data?: Json;
          channels?: Database['public']['Enums']['notification_channel'][];
          requires_acknowledgement?: boolean;
          read_at?: string | null;
          acknowledged_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          incident_id?: string | null;
          payslip_id?: string | null;
          title?: string;
          body?: string;
          data?: Json;
          channels?: Database['public']['Enums']['notification_channel'][];
          requires_acknowledgement?: boolean;
          read_at?: string | null;
          acknowledged_at?: string | null;
          created_at?: string;
        };
        Relationships: [
          { foreignKeyName: 'notifications_incident_id_fkey'; columns: ["incident_id"]; isOneToOne: false; referencedRelation: 'incidents'; referencedColumns: ["id"] },
          { foreignKeyName: 'notifications_payslip_id_fkey'; columns: ["payslip_id"]; isOneToOne: false; referencedRelation: 'payslips'; referencedColumns: ["id"] },
          { foreignKeyName: 'notifications_user_id_fkey'; columns: ["user_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
        ];
      };
      payslips: {
        Row: {
          id: string;
          employee_id: string;
          period_start: string;
          period_end: string;
          pay_date: string;
          currency: string;
          base_pay_minor: number;
          overtime_minor: number;
          bonus_minor: number;
          income_tax_minor: number;
          social_insurance_minor: number;
          pension_minor: number;
          student_loan_minor: number;
          other_deductions_minor: number;
          gross_minor: number | null;
          deductions_minor: number | null;
          net_minor: number | null;
          calculation: Json;
          pdf_r2_key: string | null;
          status: Database['public']['Enums']['payslip_status'];
          issued_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          employee_id: string;
          period_start: string;
          period_end: string;
          pay_date: string;
          currency?: string;
          base_pay_minor?: number;
          overtime_minor?: number;
          bonus_minor?: number;
          income_tax_minor?: number;
          social_insurance_minor?: number;
          pension_minor?: number;
          student_loan_minor?: number;
          other_deductions_minor?: number;
          gross_minor?: never;
          deductions_minor?: never;
          net_minor?: never;
          calculation?: Json;
          pdf_r2_key?: string | null;
          status?: Database['public']['Enums']['payslip_status'];
          issued_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          employee_id?: string;
          period_start?: string;
          period_end?: string;
          pay_date?: string;
          currency?: string;
          base_pay_minor?: number;
          overtime_minor?: number;
          bonus_minor?: number;
          income_tax_minor?: number;
          social_insurance_minor?: number;
          pension_minor?: number;
          student_loan_minor?: number;
          other_deductions_minor?: number;
          gross_minor?: never;
          deductions_minor?: never;
          net_minor?: never;
          calculation?: Json;
          pdf_r2_key?: string | null;
          status?: Database['public']['Enums']['payslip_status'];
          issued_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          { foreignKeyName: 'payslips_employee_id_fkey'; columns: ["employee_id"]; isOneToOne: false; referencedRelation: 'employees'; referencedColumns: ["id"] },
        ];
      };
      profiles: {
        Row: {
          id: string;
          role: Database['public']['Enums']['user_role'];
          tier: Database['public']['Enums']['subscription_tier'];
          display_name: string | null;
          avatar_key: string | null;
          persona: Database['public']['Enums']['vibe_persona'] | null;
          home_currency: string;
          locale: string;
          onboarded_at: string | null;
          created_at: string;
          updated_at: string;
          birth_date: string | null;
          guardian_id: string | null;
        };
        Insert: {
          id: string;
          role?: Database['public']['Enums']['user_role'];
          tier?: Database['public']['Enums']['subscription_tier'];
          display_name?: string | null;
          avatar_key?: string | null;
          persona?: Database['public']['Enums']['vibe_persona'] | null;
          home_currency?: string;
          locale?: string;
          onboarded_at?: string | null;
          created_at?: string;
          updated_at?: string;
          birth_date?: string | null;
          guardian_id?: string | null;
        };
        Update: {
          id?: string;
          role?: Database['public']['Enums']['user_role'];
          tier?: Database['public']['Enums']['subscription_tier'];
          display_name?: string | null;
          avatar_key?: string | null;
          persona?: Database['public']['Enums']['vibe_persona'] | null;
          home_currency?: string;
          locale?: string;
          onboarded_at?: string | null;
          created_at?: string;
          updated_at?: string;
          birth_date?: string | null;
          guardian_id?: string | null;
        };
        Relationships: [
          { foreignKeyName: 'profiles_guardian_id_fkey'; columns: ["guardian_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
        ];
      };
      split_bill_participants: {
        Row: {
          id: string;
          split_bill_id: string;
          user_id: string | null;
          name: string;
          share_minor: number;
          paid_at: string | null;
        };
        Insert: {
          id?: string;
          split_bill_id: string;
          user_id?: string | null;
          name: string;
          share_minor: number;
          paid_at?: string | null;
        };
        Update: {
          id?: string;
          split_bill_id?: string;
          user_id?: string | null;
          name?: string;
          share_minor?: number;
          paid_at?: string | null;
        };
        Relationships: [
          { foreignKeyName: 'split_bill_participants_split_bill_id_fkey'; columns: ["split_bill_id"]; isOneToOne: false; referencedRelation: 'split_bills'; referencedColumns: ["id"] },
          { foreignKeyName: 'split_bill_participants_user_id_fkey'; columns: ["user_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
        ];
      };
      split_bills: {
        Row: {
          id: string;
          owner_id: string;
          title: string;
          receipt_key: string | null;
          ocr_result: Json | null;
          currency: string;
          total_minor: number;
          settle_currency: string;
          fx_rate: number;
          fx_rate_at: string | null;
          status: Database['public']['Enums']['split_status'];
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          owner_id?: string;
          title: string;
          receipt_key?: string | null;
          ocr_result?: Json | null;
          currency: string;
          total_minor: number;
          settle_currency: string;
          fx_rate?: number;
          fx_rate_at?: string | null;
          status?: Database['public']['Enums']['split_status'];
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          title?: string;
          receipt_key?: string | null;
          ocr_result?: Json | null;
          currency?: string;
          total_minor?: number;
          settle_currency?: string;
          fx_rate?: number;
          fx_rate_at?: string | null;
          status?: Database['public']['Enums']['split_status'];
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          { foreignKeyName: 'split_bills_owner_id_fkey'; columns: ["owner_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
        ];
      };
      spots: {
        Row: {
          id: string;
          google_place_id: string;
          label: string | null;
          latitude: number | null;
          longitude: number | null;
          location_source: string | null;
          wikipedia_title: string | null;
          wikipedia_summary: string | null;
          wikipedia_url: string | null;
          wikipedia_fetched_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          google_place_id: string;
          label?: string | null;
          latitude?: number | null;
          longitude?: number | null;
          location_source?: string | null;
          wikipedia_title?: string | null;
          wikipedia_summary?: string | null;
          wikipedia_url?: string | null;
          wikipedia_fetched_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          google_place_id?: string;
          label?: string | null;
          latitude?: number | null;
          longitude?: number | null;
          location_source?: string | null;
          wikipedia_title?: string | null;
          wikipedia_summary?: string | null;
          wikipedia_url?: string | null;
          wikipedia_fetched_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
        ];
      };
      system_configs: {
        Row: {
          key: string;
          value: Json;
          description: string | null;
          is_public: boolean;
          updated_by: string | null;
          updated_at: string;
        };
        Insert: {
          key: string;
          value: Json;
          description?: string | null;
          is_public?: boolean;
          updated_by?: string | null;
          updated_at?: string;
        };
        Update: {
          key?: string;
          value?: Json;
          description?: string | null;
          is_public?: boolean;
          updated_by?: string | null;
          updated_at?: string;
        };
        Relationships: [
        ];
      };
      vibe_checkins: {
        Row: {
          id: string;
          user_id: string;
          spot_id: string;
          video_key: string;
          duration_seconds: number;
          created_at: string;
          expires_at: string;
          share_now: boolean;
          show_name: boolean;
          visible_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string;
          spot_id: string;
          video_key: string;
          duration_seconds: number;
          created_at?: string;
          expires_at?: string;
          share_now?: boolean;
          show_name?: boolean;
          visible_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          spot_id?: string;
          video_key?: string;
          duration_seconds?: number;
          created_at?: string;
          expires_at?: string;
          share_now?: boolean;
          show_name?: boolean;
          visible_at?: string;
        };
        Relationships: [
          { foreignKeyName: 'vibe_checkins_spot_id_fkey'; columns: ["spot_id"]; isOneToOne: false; referencedRelation: 'spots'; referencedColumns: ["id"] },
          { foreignKeyName: 'vibe_checkins_user_id_fkey'; columns: ["user_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
        ];
      };
      wardrobe_items: {
        Row: {
          id: string;
          user_id: string;
          image_key: string;
          category: string | null;
          colours: string[];
          warmth: number | null;
          waterproof: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string;
          image_key: string;
          category?: string | null;
          colours?: string[];
          warmth?: number | null;
          waterproof?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          image_key?: string;
          category?: string | null;
          colours?: string[];
          warmth?: number | null;
          waterproof?: boolean;
          created_at?: string;
        };
        Relationships: [
          { foreignKeyName: 'wardrobe_items_user_id_fkey'; columns: ["user_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
        ];
      };
      working_hours: {
        Row: {
          id: string;
          employee_id: string;
          kind: Database['public']['Enums']['time_entry_kind'];
          started_at: string;
          ended_at: string | null;
          break_minutes: number;
          worked_minutes: number | null;
          status: Database['public']['Enums']['time_entry_status'];
          note: string | null;
          reviewed_by: string | null;
          reviewed_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          employee_id: string;
          kind?: Database['public']['Enums']['time_entry_kind'];
          started_at?: string;
          ended_at?: string | null;
          break_minutes?: number;
          worked_minutes?: never;
          status?: Database['public']['Enums']['time_entry_status'];
          note?: string | null;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          employee_id?: string;
          kind?: Database['public']['Enums']['time_entry_kind'];
          started_at?: string;
          ended_at?: string | null;
          break_minutes?: number;
          worked_minutes?: never;
          status?: Database['public']['Enums']['time_entry_status'];
          note?: string | null;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          { foreignKeyName: 'working_hours_employee_id_fkey'; columns: ["employee_id"]; isOneToOne: false; referencedRelation: 'employees'; referencedColumns: ["id"] },
        ];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      acknowledge_notification: { Args: { notification_id: string }; Returns: string };
      can_use_location: { Args: never; Returns: boolean };
      consume_ai_request: { Args: never; Returns: number };
      create_family_code: { Args: never; Returns: string };
      get_employee_pii: { Args: { employee: string }; Returns: { national_id: string; bank_sort_code: string; bank_account: string }[] };
      join_family: { Args: { code: string }; Returns: undefined };
      live_checkins: { Args: { only_spot: string }; Returns: { id: string; spot_id: string; video_key: string; duration_seconds: number; display_name: string; is_mine: boolean }[] };
      mark_notification_read: { Args: { notification_id: string }; Returns: undefined };
      purge_expired_checkins: { Args: never; Returns: string[] };
      set_birth_date: { Args: { born: string }; Returns: string };
      set_employee_pii: { Args: { employee: string; national_id: string; bank_sort_code: string; bank_account: string }; Returns: undefined };
    };
    Enums: {
      campaign_kind: 'SKIP_THE_LINE' | 'DISCOUNT' | 'CREATOR_SPONSORSHIP';
      campaign_status: 'DRAFT' | 'LIVE' | 'PAUSED' | 'ENDED';
      content_visibility: 'PRIVATE' | 'PUBLIC';
      delivery_status: 'QUEUED' | 'SENT' | 'DELIVERED' | 'FAILED';
      employment_status: 'ACTIVE' | 'ON_LEAVE' | 'TERMINATED';
      incident_category: 'BUG' | 'PAYMENT' | 'VENUE_DISPUTE' | 'ACCOUNT' | 'SYSTEM_ALERT' | 'OTHER';
      incident_severity: 'P1' | 'P2' | 'P3' | 'P4';
      incident_status: 'OPEN' | 'INVESTIGATING' | 'IDENTIFIED' | 'FIX_DEPLOYED' | 'RESOLVED' | 'CLOSED';
      notification_channel: 'email' | 'push' | 'in_app';
      pay_basis: 'SALARIED' | 'HOURLY';
      payslip_status: 'DRAFT' | 'ISSUED' | 'VOID';
      split_status: 'OPEN' | 'SETTLED' | 'CANCELLED';
      subscription_tier: 'FREE' | 'PRO' | 'TRIP_PASS';
      time_entry_kind: 'REGULAR' | 'OVERTIME' | 'PTO' | 'SICK';
      time_entry_status: 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED';
      user_role: 'B2C_USER' | 'B2B_PARTNER' | 'SUPPORT_AGENT' | 'HR_FINANCE_MANAGER' | 'SUPER_ADMIN';
      verification_status: 'PENDING' | 'VERIFIED' | 'REJECTED';
      vibe_persona: 'TRAVELLER' | 'CREATOR' | 'EXPLORER';
    };
    CompositeTypes: { [_ in never]: never };
  };
};
