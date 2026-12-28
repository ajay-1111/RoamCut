// RoamCut. Author: Ajay Reddy Gopu
// Generated from supabase/migrations by `npm run gen:types`. Do not edit.
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      activity_days: {
        Row: {
          user_id: string;
          day: string;
        };
        Insert: {
          user_id: string;
          day?: string;
        };
        Update: {
          user_id?: string;
          day?: string;
        };
        Relationships: [
          { foreignKeyName: 'activity_days_user_id_fkey'; columns: ["user_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
        ];
      };
      agreements: {
        Row: {
          user_id: string;
          version: string;
          agreed_at: string;
        };
        Insert: {
          user_id: string;
          version: string;
          agreed_at?: string;
        };
        Update: {
          user_id?: string;
          version?: string;
          agreed_at?: string;
        };
        Relationships: [
          { foreignKeyName: 'agreements_user_id_fkey'; columns: ["user_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
        ];
      };
      ai_calls: {
        Row: {
          id: number;
          user_id: string | null;
          kind: string;
          model: string;
          input_tokens: number;
          output_tokens: number;
          cost_micros: number;
          created_at: string;
        };
        Insert: {
          id?: never;
          user_id?: string | null;
          kind: string;
          model: string;
          input_tokens?: number;
          output_tokens?: number;
          cost_micros?: number;
          created_at?: string;
        };
        Update: {
          id?: never;
          user_id?: string | null;
          kind?: string;
          model?: string;
          input_tokens?: number;
          output_tokens?: number;
          cost_micros?: number;
          created_at?: string;
        };
        Relationships: [
          { foreignKeyName: 'ai_calls_user_id_fkey'; columns: ["user_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
        ];
      };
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
          min_followers: number | null;
          max_followers: number | null;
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
          min_followers?: number | null;
          max_followers?: number | null;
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
          min_followers?: number | null;
          max_followers?: number | null;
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
      blocks: {
        Row: {
          user_id: string;
          blocked_id: string;
        };
        Insert: {
          user_id: string;
          blocked_id: string;
        };
        Update: {
          user_id?: string;
          blocked_id?: string;
        };
        Relationships: [
          { foreignKeyName: 'blocks_blocked_id_fkey'; columns: ["blocked_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
          { foreignKeyName: 'blocks_user_id_fkey'; columns: ["user_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
        ];
      };
      campaign_views: {
        Row: {
          campaign_id: string;
          user_id: string;
          day: string;
          opened: boolean;
        };
        Insert: {
          campaign_id: string;
          user_id: string;
          day?: string;
          opened?: boolean;
        };
        Update: {
          campaign_id?: string;
          user_id?: string;
          day?: string;
          opened?: boolean;
        };
        Relationships: [
          { foreignKeyName: 'campaign_views_campaign_id_fkey'; columns: ["campaign_id"]; isOneToOne: false; referencedRelation: 'b2b_campaigns'; referencedColumns: ["id"] },
          { foreignKeyName: 'campaign_views_user_id_fkey'; columns: ["user_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
        ];
      };
      checkin_reports: {
        Row: {
          checkin_id: string;
          user_id: string;
          created_at: string;
        };
        Insert: {
          checkin_id: string;
          user_id: string;
          created_at?: string;
        };
        Update: {
          checkin_id?: string;
          user_id?: string;
          created_at?: string;
        };
        Relationships: [
          { foreignKeyName: 'checkin_reports_checkin_id_fkey'; columns: ["checkin_id"]; isOneToOne: false; referencedRelation: 'vibe_checkins'; referencedColumns: ["id"] },
          { foreignKeyName: 'checkin_reports_user_id_fkey'; columns: ["user_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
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
          topic: string | null;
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
          topic?: string | null;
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
          topic?: string | null;
        };
        Relationships: [
          { foreignKeyName: 'content_items_author_id_fkey'; columns: ["author_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
          { foreignKeyName: 'content_items_spot_id_fkey'; columns: ["spot_id"]; isOneToOne: false; referencedRelation: 'spots'; referencedColumns: ["id"] },
        ];
      };
      deal_applications: {
        Row: {
          id: string;
          campaign_id: string;
          creator_id: string;
          pitch: string;
          status: Database['public']['Enums']['application_status'];
          delivery_url: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          campaign_id: string;
          creator_id: string;
          pitch: string;
          status?: Database['public']['Enums']['application_status'];
          delivery_url?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          campaign_id?: string;
          creator_id?: string;
          pitch?: string;
          status?: Database['public']['Enums']['application_status'];
          delivery_url?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          { foreignKeyName: 'deal_applications_campaign_id_fkey'; columns: ["campaign_id"]; isOneToOne: false; referencedRelation: 'b2b_campaigns'; referencedColumns: ["id"] },
          { foreignKeyName: 'deal_applications_creator_id_fkey'; columns: ["creator_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
        ];
      };
      direction_research: {
        Row: {
          direction_id: string;
          found: Json;
        };
        Insert: {
          direction_id: string;
          found: Json;
        };
        Update: {
          direction_id?: string;
          found?: Json;
        };
        Relationships: [
          { foreignKeyName: 'direction_research_direction_id_fkey'; columns: ["direction_id"]; isOneToOne: false; referencedRelation: 'directions'; referencedColumns: ["id"] },
        ];
      };
      directions: {
        Row: {
          id: string;
          owner_id: string;
          brief: Json;
          answer: Json | null;
          status: Database['public']['Enums']['film_status'];
          problem: string | null;
          attempts: number;
          started_at: string | null;
          created_at: string;
          updated_at: string;
          edits_of: string | null;
          wish: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          brief: Json;
          answer?: Json | null;
          status?: Database['public']['Enums']['film_status'];
          problem?: string | null;
          attempts?: number;
          started_at?: string | null;
          created_at?: string;
          updated_at?: string;
          edits_of?: string | null;
          wish?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          brief?: Json;
          answer?: Json | null;
          status?: Database['public']['Enums']['film_status'];
          problem?: string | null;
          attempts?: number;
          started_at?: string | null;
          created_at?: string;
          updated_at?: string;
          edits_of?: string | null;
          wish?: string;
        };
        Relationships: [
          { foreignKeyName: 'directions_edits_of_fkey'; columns: ["edits_of"]; isOneToOne: false; referencedRelation: 'directions'; referencedColumns: ["id"] },
          { foreignKeyName: 'directions_owner_id_fkey'; columns: ["owner_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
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
      ended_subscriptions: {
        Row: {
          subscription_id: string;
          provider: string;
          created_at: string;
        };
        Insert: {
          subscription_id: string;
          provider: string;
          created_at?: string;
        };
        Update: {
          subscription_id?: string;
          provider?: string;
          created_at?: string;
        };
        Relationships: [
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
      files: {
        Row: {
          key: string;
          owner_id: string;
          kind: string;
          created_at: string;
          credit: string;
          on_phone_at: string | null;
        };
        Insert: {
          key: string;
          owner_id: string;
          kind: string;
          created_at?: string;
          credit?: string;
          on_phone_at?: string | null;
        };
        Update: {
          key?: string;
          owner_id?: string;
          kind?: string;
          created_at?: string;
          credit?: string;
          on_phone_at?: string | null;
        };
        Relationships: [
          { foreignKeyName: 'files_owner_id_fkey'; columns: ["owner_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
        ];
      };
      film_extras: {
        Row: {
          id: string;
          owner_id: string;
          payment_id: string | null;
          format: Database['public']['Enums']['film_format'];
          seconds: number;
          total: number;
          used: number;
          expires_at: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          payment_id?: string | null;
          format: Database['public']['Enums']['film_format'];
          seconds: number;
          total: number;
          used?: number;
          expires_at: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          payment_id?: string | null;
          format?: Database['public']['Enums']['film_format'];
          seconds?: number;
          total?: number;
          used?: number;
          expires_at?: string;
          created_at?: string;
        };
        Relationships: [
          { foreignKeyName: 'film_extras_owner_id_fkey'; columns: ["owner_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
          { foreignKeyName: 'film_extras_payment_id_fkey'; columns: ["payment_id"]; isOneToOne: false; referencedRelation: 'payments'; referencedColumns: ["id"] },
        ];
      };
      film_uses: {
        Row: {
          id: number;
          owner_id: string;
          film_id: string | null;
          format: Database['public']['Enums']['film_format'];
          paid_by: Database['public']['Enums']['film_paid_by'];
          extra_id: string | null;
          returned: boolean;
          created_at: string;
        };
        Insert: {
          id?: never;
          owner_id: string;
          film_id?: string | null;
          format: Database['public']['Enums']['film_format'];
          paid_by: Database['public']['Enums']['film_paid_by'];
          extra_id?: string | null;
          returned?: boolean;
          created_at?: string;
        };
        Update: {
          id?: never;
          owner_id?: string;
          film_id?: string | null;
          format?: Database['public']['Enums']['film_format'];
          paid_by?: Database['public']['Enums']['film_paid_by'];
          extra_id?: string | null;
          returned?: boolean;
          created_at?: string;
        };
        Relationships: [
          { foreignKeyName: 'film_uses_extra_id_fkey'; columns: ["extra_id"]; isOneToOne: false; referencedRelation: 'film_extras'; referencedColumns: ["id"] },
          { foreignKeyName: 'film_uses_film_id_fkey'; columns: ["film_id"]; isOneToOne: false; referencedRelation: 'films'; referencedColumns: ["id"] },
          { foreignKeyName: 'film_uses_owner_id_fkey'; columns: ["owner_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
        ];
      };
      films: {
        Row: {
          id: string;
          owner_id: string;
          title: string;
          format: Database['public']['Enums']['film_format'];
          design: Json;
          status: Database['public']['Enums']['film_status'];
          preview: boolean;
          preview_key: string | null;
          film_key: string | null;
          seconds: number | null;
          height: number;
          paid_seconds: number;
          retakes: number;
          problem: string | null;
          attempts: number;
          started_at: string | null;
          created_at: string;
          updated_at: string;
          direction_id: string | null;
        };
        Insert: {
          id?: string;
          owner_id: string;
          title: string;
          format: Database['public']['Enums']['film_format'];
          design: Json;
          status?: Database['public']['Enums']['film_status'];
          preview: boolean;
          preview_key?: string | null;
          film_key?: string | null;
          seconds?: number | null;
          height?: number;
          paid_seconds?: number;
          retakes?: number;
          problem?: string | null;
          attempts?: number;
          started_at?: string | null;
          created_at?: string;
          updated_at?: string;
          direction_id?: string | null;
        };
        Update: {
          id?: string;
          owner_id?: string;
          title?: string;
          format?: Database['public']['Enums']['film_format'];
          design?: Json;
          status?: Database['public']['Enums']['film_status'];
          preview?: boolean;
          preview_key?: string | null;
          film_key?: string | null;
          seconds?: number | null;
          height?: number;
          paid_seconds?: number;
          retakes?: number;
          problem?: string | null;
          attempts?: number;
          started_at?: string | null;
          created_at?: string;
          updated_at?: string;
          direction_id?: string | null;
        };
        Relationships: [
          { foreignKeyName: 'films_direction_id_fkey'; columns: ["direction_id"]; isOneToOne: false; referencedRelation: 'directions'; referencedColumns: ["id"] },
          { foreignKeyName: 'films_owner_id_fkey'; columns: ["owner_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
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
          late_alert: boolean;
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
          late_alert?: boolean;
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
          late_alert?: boolean;
        };
        Relationships: [
          { foreignKeyName: 'incidents_assignee_id_fkey'; columns: ["assignee_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
          { foreignKeyName: 'incidents_reporter_id_fkey'; columns: ["reporter_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
        ];
      };
      linked_channels: {
        Row: {
          user_id: string;
          network: string;
          channel_id: string;
          handle: string;
          title: string;
          followers: number;
          checked_at: string;
        };
        Insert: {
          user_id: string;
          network: string;
          channel_id: string;
          handle: string;
          title: string;
          followers: number;
          checked_at?: string;
        };
        Update: {
          user_id?: string;
          network?: string;
          channel_id?: string;
          handle?: string;
          title?: string;
          followers?: number;
          checked_at?: string;
        };
        Relationships: [
          { foreignKeyName: 'linked_channels_user_id_fkey'; columns: ["user_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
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
          attempts: number;
          next_try_at: string;
        };
        Insert: {
          id?: string;
          notification_id: string;
          channel: Database['public']['Enums']['notification_channel'];
          status?: Database['public']['Enums']['delivery_status'];
          provider_id?: string | null;
          error?: string | null;
          updated_at?: string;
          attempts?: number;
          next_try_at?: string;
        };
        Update: {
          id?: string;
          notification_id?: string;
          channel?: Database['public']['Enums']['notification_channel'];
          status?: Database['public']['Enums']['delivery_status'];
          provider_id?: string | null;
          error?: string | null;
          updated_at?: string;
          attempts?: number;
          next_try_at?: string;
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
      passes: {
        Row: {
          id: string;
          campaign_id: string;
          user_id: string;
          code: string;
          status: Database['public']['Enums']['pass_status'];
          valid_on: string;
          used_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          campaign_id: string;
          user_id: string;
          code: string;
          status?: Database['public']['Enums']['pass_status'];
          valid_on?: string;
          used_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          campaign_id?: string;
          user_id?: string;
          code?: string;
          status?: Database['public']['Enums']['pass_status'];
          valid_on?: string;
          used_at?: string | null;
          created_at?: string;
        };
        Relationships: [
          { foreignKeyName: 'passes_campaign_id_fkey'; columns: ["campaign_id"]; isOneToOne: false; referencedRelation: 'b2b_campaigns'; referencedColumns: ["id"] },
          { foreignKeyName: 'passes_user_id_fkey'; columns: ["user_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
        ];
      };
      payments: {
        Row: {
          id: string;
          purpose: Database['public']['Enums']['payment_purpose'];
          payer_id: string | null;
          payee_id: string | null;
          subject_id: string;
          description: string;
          amount_minor: number;
          fee_minor: number;
          currency: string;
          status: Database['public']['Enums']['payment_status'];
          provider: string | null;
          provider_id: string | null;
          page_url: string | null;
          created_at: string;
          paid_at: string | null;
          item: string | null;
          renews_minor: number | null;
        };
        Insert: {
          id?: string;
          purpose: Database['public']['Enums']['payment_purpose'];
          payer_id?: string | null;
          payee_id?: string | null;
          subject_id: string;
          description: string;
          amount_minor: number;
          fee_minor?: number;
          currency: string;
          status?: Database['public']['Enums']['payment_status'];
          provider?: string | null;
          provider_id?: string | null;
          page_url?: string | null;
          created_at?: string;
          paid_at?: string | null;
          item?: string | null;
          renews_minor?: number | null;
        };
        Update: {
          id?: string;
          purpose?: Database['public']['Enums']['payment_purpose'];
          payer_id?: string | null;
          payee_id?: string | null;
          subject_id?: string;
          description?: string;
          amount_minor?: number;
          fee_minor?: number;
          currency?: string;
          status?: Database['public']['Enums']['payment_status'];
          provider?: string | null;
          provider_id?: string | null;
          page_url?: string | null;
          created_at?: string;
          paid_at?: string | null;
          item?: string | null;
          renews_minor?: number | null;
        };
        Relationships: [
          { foreignKeyName: 'payments_payee_id_fkey'; columns: ["payee_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
          { foreignKeyName: 'payments_payer_id_fkey'; columns: ["payer_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
        ];
      };
      payout_accounts: {
        Row: {
          user_id: string;
          provider: string;
          account_id: string;
          ready: boolean;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          provider: string;
          account_id: string;
          ready?: boolean;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          provider?: string;
          account_id?: string;
          ready?: boolean;
          updated_at?: string;
        };
        Relationships: [
          { foreignKeyName: 'payout_accounts_user_id_fkey'; columns: ["user_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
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
          tier_expires_at: string | null;
          handle: string | null;
          bio: string | null;
          followers: Json;
          media_kit_public: boolean;
          plan_started_at: string | null;
          terms_version: string | null;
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
          tier_expires_at?: string | null;
          handle?: string | null;
          bio?: string | null;
          followers?: Json;
          media_kit_public?: boolean;
          plan_started_at?: string | null;
          terms_version?: string | null;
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
          tier_expires_at?: string | null;
          handle?: string | null;
          bio?: string | null;
          followers?: Json;
          media_kit_public?: boolean;
          plan_started_at?: string | null;
          terms_version?: string | null;
        };
        Relationships: [
          { foreignKeyName: 'profiles_guardian_id_fkey'; columns: ["guardian_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
        ];
      };
      push_tokens: {
        Row: {
          token: string;
          user_id: string;
          updated_at: string;
        };
        Insert: {
          token: string;
          user_id: string;
          updated_at?: string;
        };
        Update: {
          token?: string;
          user_id?: string;
          updated_at?: string;
        };
        Relationships: [
          { foreignKeyName: 'push_tokens_user_id_fkey'; columns: ["user_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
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
          pay_token: string;
        };
        Insert: {
          id?: string;
          split_bill_id: string;
          user_id?: string | null;
          name: string;
          share_minor: number;
          paid_at?: string | null;
          pay_token?: string;
        };
        Update: {
          id?: string;
          split_bill_id?: string;
          user_id?: string | null;
          name?: string;
          share_minor?: number;
          paid_at?: string | null;
          pay_token?: string;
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
          google_place_id: string | null;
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
          osm_id: string | null;
        };
        Insert: {
          id?: string;
          google_place_id?: string | null;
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
          osm_id?: string | null;
        };
        Update: {
          id?: string;
          google_place_id?: string | null;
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
          osm_id?: string | null;
        };
        Relationships: [
        ];
      };
      subscriptions: {
        Row: {
          user_id: string;
          provider: string;
          subscription_id: string;
          active: boolean;
          updated_at: string;
          tier: Database['public']['Enums']['subscription_tier'];
          yearly: boolean;
          price_minor: number;
          paid_at: string;
        };
        Insert: {
          user_id: string;
          provider: string;
          subscription_id: string;
          active?: boolean;
          updated_at?: string;
          tier: Database['public']['Enums']['subscription_tier'];
          yearly?: boolean;
          price_minor?: number;
          paid_at?: string;
        };
        Update: {
          user_id?: string;
          provider?: string;
          subscription_id?: string;
          active?: boolean;
          updated_at?: string;
          tier?: Database['public']['Enums']['subscription_tier'];
          yearly?: boolean;
          price_minor?: number;
          paid_at?: string;
        };
        Relationships: [
          { foreignKeyName: 'subscriptions_user_id_fkey'; columns: ["user_id"]; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ["id"] },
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
      agree_to_terms: { Args: { version: string }; Returns: undefined };
      answer_application: { Args: { application: string; accept: boolean }; Returns: undefined };
      apply_to_deal: { Args: { campaign: string; pitch_text: string }; Returns: string };
      bill_share: { Args: { token: string }; Returns: { title: string; owner_name: string; name: string; amount_minor: number; currency: string; paid: boolean }[] };
      can_use_location: { Args: never; Returns: boolean };
      check_second_step: { Args: never; Returns: undefined };
      claim_channels: { Args: { kind: string; batch: number }; Returns: { user_id: string; channel_id: string; handle: string }[] };
      claim_deliveries: { Args: { batch?: number }; Returns: { id: string; channel: Database['public']['Enums']['notification_channel']; title: string; body: string; email: string; tokens: string[] }[] };
      claim_direction: { Args: never; Returns: string[] };
      claim_film: { Args: never; Returns: string[] };
      claim_pass: { Args: { campaign: string }; Returns: string };
      consume_ai_request: { Args: never; Returns: number };
      create_family_code: { Args: never; Returns: string };
      deliver_deal: { Args: { application: string; url: string }; Returns: undefined };
      directions_left: { Args: never; Returns: number };
      drop_push_token: { Args: { device_token: string }; Returns: undefined };
      edits_left: { Args: never; Returns: number };
      end_subscription: { Args: { subscription: string }; Returns: undefined };
      executive_days: { Args: { first_day: string; last_day: string }; Returns: { day: string; new_users: number; active_users: number; content: number; checkins: number; b2c_minor: number; b2b_minor: number; ai_calls: number; ai_micros: number; incidents: number }[] };
      executive_now: { Args: never; Returns: { users: number; monthly_users: number; paying: number; partners: number; open_incidents: number; late_incidents: number; payroll_minor: number; roles: Json; tiers: Json }[] };
      export_my_data: { Args: never; Returns: Json };
      film_allowance: { Args: never; Returns: { tier: Database['public']['Enums']['subscription_tier']; reels_left: number; reel_seconds: number; vlogs_left: number; vlog_seconds: number; previews_left: number; extra_reels: number; extra_vlogs: number; refills_on: string; ends_on: string }[] };
      find_people: { Args: { search: string }; Returns: { id: string; email: string; display_name: string; role: Database['public']['Enums']['user_role']; tier: Database['public']['Enums']['subscription_tier']; created_at: string }[] };
      finish_delivery: { Args: { delivery: string; sent: boolean; problem?: string }; Returns: undefined };
      finish_direction: { Args: { direction: string; answer: Json; trouble?: string; research?: Json }; Returns: undefined };
      finish_film: { Args: { film: string; made_key: string; made_seconds: number; trouble?: string }; Returns: undefined };
      get_employee_pii: { Args: { employee: string }; Returns: { national_id: string; bank_sort_code: string; bank_account: string }[] };
      join_family: { Args: { code: string }; Returns: undefined };
      keep_on_phone: { Args: { owner: string; film: string }; Returns: string[] };
      live_checkins: { Args: { near_lat?: number; near_lng?: number }; Returns: { id: string; spot_id: string; place: string; latitude: number; longitude: number; video_key: string; duration_seconds: number; display_name: string; is_mine: boolean }[] };
      live_offers: { Args: { near_lat?: number; near_lng?: number }; Returns: { id: string; kind: Database['public']['Enums']['campaign_kind']; title: string; terms: string; price_minor: number; discount_pct: number; currency: string; left_today: number; business_name: string; spot_id: string; place: string; latitude: number; longitude: number }[] };
      mark_active: { Args: never; Returns: undefined };
      mark_notification_read: { Args: { notification_id: string }; Returns: undefined };
      media_kit: { Args: { kit_handle: string }; Returns: { display_name: string; handle: string; bio: string; persona: Database['public']['Enums']['vibe_persona']; followers: Json; public_clips: number; deals_done: number; checked: string[] }[] };
      my_team: { Args: never; Returns: { id: string; full_name: string }[] };
      open_deals: { Args: never; Returns: { id: string; title: string; brief: string; terms: string; budget_minor: number; currency: string; business_name: string; ends_at: string; application_id: string; application_status: Database['public']['Enums']['application_status']; min_followers: number; max_followers: number; fits: boolean }[] };
      partner_applicants: { Args: { partner: string }; Returns: { id: string; campaign_id: string; deal: string; budget_minor: number; currency: string; creator: string; handle: string; bio: string; followers: Json; checked: string[]; pitch: string; status: Database['public']['Enums']['application_status']; delivery_url: string; created_at: string }[] };
      partner_report: { Args: { partner: string; days?: number }; Returns: { seen: number; opened: number; taken: number; used: number; clips: number; income_minor: number; deals_minor: number }[] };
      purge_expired_checkins: { Args: never; Returns: string[] };
      queue_direction: { Args: { owner: string; wanted: Json }; Returns: string };
      queue_edit: { Args: { owner: string; source: string; wanted: Json; wish: string }; Returns: string };
      queue_film: { Args: { owner: string; film: string; film_title: string; kind: Database['public']['Enums']['film_format']; film_design: Json; film_seconds: number; only_preview: boolean }; Returns: string };
      raise_alerts: { Args: never; Returns: number };
      record_offer_views: { Args: { campaigns: string[]; were_opened?: boolean }; Returns: undefined };
      redeem_pass: { Args: { pass_code: string }; Returns: { title: string; holder: string; discount_pct: number }[] };
      refund_payment: { Args: { payment: string }; Returns: boolean };
      renew_subscription: { Args: { subscription: string; invoice: string; amount: number; code: string }; Returns: undefined };
      report_checkin: { Args: { checkin: string; reason: string; block_author?: boolean }; Returns: undefined };
      save_push_token: { Args: { device_token: string }; Returns: undefined };
      set_birth_date: { Args: { born: string }; Returns: string };
      set_employee_pii: { Args: { employee: string; national_id: string; bank_sort_code: string; bank_account: string }; Returns: undefined };
      settle_payment: { Args: { payment: string; subscription?: string }; Returns: boolean };
      start_bill_payment: { Args: { token: string }; Returns: string };
      start_payment: { Args: { what: Database['public']['Enums']['payment_purpose']; subject?: string; chosen?: string }; Returns: string };
      support_staff: { Args: never; Returns: { id: string; display_name: string }[] };
      unused_files: { Args: never; Returns: string[] };
    };
    Enums: {
      application_status: 'APPLIED' | 'ACCEPTED' | 'DECLINED' | 'DELIVERED' | 'PAID';
      campaign_kind: 'SKIP_THE_LINE' | 'DISCOUNT' | 'CREATOR_SPONSORSHIP';
      campaign_status: 'DRAFT' | 'LIVE' | 'PAUSED' | 'ENDED';
      content_visibility: 'PRIVATE' | 'PUBLIC';
      delivery_status: 'QUEUED' | 'SENT' | 'DELIVERED' | 'FAILED';
      employment_status: 'ACTIVE' | 'ON_LEAVE' | 'TERMINATED';
      film_format: 'REEL' | 'VLOG';
      film_paid_by: 'PREVIEW' | 'PLAN' | 'EXTRA';
      film_status: 'QUEUED' | 'WORKING' | 'READY' | 'FAILED';
      incident_category: 'BUG' | 'PAYMENT' | 'VENUE_DISPUTE' | 'ACCOUNT' | 'SYSTEM_ALERT' | 'FILM' | 'OTHER';
      incident_severity: 'P1' | 'P2' | 'P3' | 'P4';
      incident_status: 'OPEN' | 'INVESTIGATING' | 'IDENTIFIED' | 'FIX_DEPLOYED' | 'RESOLVED' | 'CLOSED';
      notification_channel: 'email' | 'push' | 'in_app';
      pass_status: 'PENDING' | 'ACTIVE' | 'USED' | 'CANCELLED';
      pay_basis: 'SALARIED' | 'HOURLY';
      payment_purpose: 'BILL_SHARE' | 'PLAN' | 'TRIP_PASS' | 'FAST_PASS' | 'DEAL' | 'EXTRA';
      payment_status: 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED';
      payslip_status: 'DRAFT' | 'ISSUED' | 'VOID';
      split_status: 'OPEN' | 'SETTLED' | 'CANCELLED';
      subscription_tier: 'FREE' | 'STUDIO' | 'TRIP_PASS' | 'STARTER' | 'CREATOR';
      time_entry_kind: 'REGULAR' | 'OVERTIME' | 'PTO' | 'SICK';
      time_entry_status: 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED';
      user_role: 'B2C_USER' | 'B2B_PARTNER' | 'SUPPORT_AGENT' | 'HR_FINANCE_MANAGER' | 'SUPER_ADMIN';
      verification_status: 'PENDING' | 'VERIFIED' | 'REJECTED';
      vibe_persona: 'TRAVELLER' | 'CREATOR' | 'EXPLORER';
    };
    CompositeTypes: { [_ in never]: never };
  };
};
