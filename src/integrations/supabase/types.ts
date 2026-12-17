export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      account_profiles: {
        Row: {
          created_at: string
          kind: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          kind: string
          user_id: string
        }
        Update: {
          created_at?: string
          kind?: string
          user_id?: string
        }
        Relationships: []
      }
      assistant_messages: {
        Row: {
          created_at: string
          id: string
          parts: NonNullable<Json>
          role: string
          thread_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          parts: NonNullable<Json>
          role: string
          thread_id: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          parts?: NonNullable<Json>
          role?: string
          thread_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assistant_messages_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "assistant_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      assistant_threads: {
        Row: {
          created_at: string
          id: string
          profile: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          profile: string
          title: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          profile?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      catalog_products: {
        Row: {
          active_ingredient: string | null
          category: string
          created_at: string
          default_unit: string
          id: string
          manufacturer: string | null
          name: string
        }
        ComputedFields: never
        Insert: {
          active_ingredient?: string | null
          category: string
          created_at?: string
          default_unit?: string
          id?: string
          manufacturer?: string | null
          name: string
        }
        Update: {
          active_ingredient?: string | null
          category?: string
          created_at?: string
          default_unit?: string
          id?: string
          manufacturer?: string | null
          name?: string
        }
        Relationships: []
      }
      companies: {
        Row: {
          city: string
          created_at: string
          created_by: string
          description: string | null
          id: string
          latitude: number | null
          longitude: number | null
          name: string
          requires_order_approval: boolean
          state: string
        }
        ComputedFields: never
        Insert: {
          city: string
          created_at?: string
          created_by: string
          description?: string | null
          id?: string
          latitude?: number | null
          longitude?: number | null
          name: string
          requires_order_approval?: boolean
          state: string
        }
        Update: {
          city?: string
          created_at?: string
          created_by?: string
          description?: string | null
          id?: string
          latitude?: number | null
          longitude?: number | null
          name?: string
          requires_order_approval?: boolean
          state?: string
        }
        Relationships: []
      }
      company_clients: {
        Row: {
          assigned_rtv_id: string | null
          company_id: string
          created_at: string
          created_by: string
          id: string
          notes: string
          producer_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_rtv_id?: string | null
          company_id: string
          created_at?: string
          created_by: string
          id?: string
          notes?: string
          producer_id: string
          updated_at?: string
        }
        Update: {
          assigned_rtv_id?: string | null
          company_id?: string
          created_at?: string
          created_by?: string
          id?: string
          notes?: string
          producer_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_clients_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      company_invitations: {
        Row: {
          accepted_by: string | null
          company_id: string
          created_at: string
          created_by: string
          email: string
          expires_at: string
          id: string
          role: Database["public"]["Enums"]["company_role"]
          status: string
          title: string
        }
        ComputedFields: never
        Insert: {
          accepted_by?: string | null
          company_id: string
          created_at?: string
          created_by: string
          email: string
          expires_at?: string
          id?: string
          role: Database["public"]["Enums"]["company_role"]
          status?: string
          title?: string
        }
        Update: {
          accepted_by?: string | null
          company_id?: string
          created_at?: string
          created_by?: string
          email?: string
          expires_at?: string
          id?: string
          role?: Database["public"]["Enums"]["company_role"]
          status?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_invitations_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      company_levels: {
        Row: {
          company_id: string
          created_at: string
          id: string
          name: string
          position: number
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          id?: string
          name: string
          position?: number
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          name?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "company_levels_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      company_members: {
        Row: {
          company_id: string
          created_at: string
          display_name: string
          ends_on: string | null
          id: string
          leader_member_id: string | null
          level_id: string | null
          price_autonomy: boolean
          role: Database["public"]["Enums"]["company_role"]
          starts_on: string
          title: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          display_name?: string
          ends_on?: string | null
          id?: string
          leader_member_id?: string | null
          level_id?: string | null
          price_autonomy?: boolean
          role: Database["public"]["Enums"]["company_role"]
          starts_on?: string
          title?: string | null
          user_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          display_name?: string
          ends_on?: string | null
          id?: string
          leader_member_id?: string | null
          level_id?: string | null
          price_autonomy?: boolean
          role?: Database["public"]["Enums"]["company_role"]
          starts_on?: string
          title?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_members_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_members_leader_member_id_fkey"
            columns: ["leader_member_id"]
            isOneToOne: false
            referencedRelation: "company_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_members_level_id_fkey"
            columns: ["level_id"]
            isOneToOne: false
            referencedRelation: "company_levels"
            referencedColumns: ["id"]
          },
        ]
      }
      company_products: {
        Row: {
          available: boolean
          brand: string
          catalog_product_id: string | null
          company_id: string
          created_at: string
          id: string
          name: string
          package: string
          unit: string
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          available?: boolean
          brand?: string
          catalog_product_id?: string | null
          company_id: string
          created_at?: string
          id?: string
          name: string
          package?: string
          unit: string
          unit_price: number
        }
        Update: {
          available?: boolean
          brand?: string
          catalog_product_id?: string | null
          company_id?: string
          created_at?: string
          id?: string
          name?: string
          package?: string
          unit?: string
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "company_products_catalog_product_id_fkey"
            columns: ["catalog_product_id"]
            isOneToOne: false
            referencedRelation: "catalog_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_products_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      company_role_permissions: {
        Row: {
          allowed: boolean
          company_id: string
          permission: string
          role: Database["public"]["Enums"]["company_role"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allowed: boolean
          company_id: string
          permission: string
          role: Database["public"]["Enums"]["company_role"]
          updated_at?: string
        }
        Update: {
          allowed?: boolean
          company_id?: string
          permission?: string
          role?: Database["public"]["Enums"]["company_role"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_role_permissions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      company_service_areas: {
        Row: {
          city: string | null
          company_id: string
          created_at: string
          id: string
          rtv_user_id: string | null
          state: string
        }
        ComputedFields: never
        Insert: {
          city?: string | null
          company_id: string
          created_at?: string
          id?: string
          rtv_user_id?: string | null
          state: string
        }
        Update: {
          city?: string | null
          company_id?: string
          created_at?: string
          id?: string
          rtv_user_id?: string | null
          state?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_service_areas_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      company_visit_checklist_items: {
        Row: {
          company_id: string
          created_at: string
          id: string
          label: string
          position: number
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          id?: string
          label: string
          position?: number
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          label?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "company_visit_checklist_items_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      favorite_companies: {
        Row: {
          company_id: string
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          user_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "favorite_companies_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      field_visit_checklist: {
        Row: {
          done: boolean
          id: string
          label: string
          position: number
          visit_id: string
        }
        ComputedFields: never
        Insert: {
          done?: boolean
          id?: string
          label: string
          position?: number
          visit_id: string
        }
        Update: {
          done?: boolean
          id?: string
          label?: string
          position?: number
          visit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "field_visit_checklist_visit_id_fkey"
            columns: ["visit_id"]
            isOneToOne: false
            referencedRelation: "field_visits"
            referencedColumns: ["id"]
          },
        ]
      }
      field_visit_photos: {
        Row: {
          caption: string
          created_at: string
          created_by: string
          id: string
          storage_path: string
          visit_id: string
        }
        ComputedFields: never
        Insert: {
          caption?: string
          created_at?: string
          created_by: string
          id?: string
          storage_path: string
          visit_id: string
        }
        Update: {
          caption?: string
          created_at?: string
          created_by?: string
          id?: string
          storage_path?: string
          visit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "field_visit_photos_visit_id_fkey"
            columns: ["visit_id"]
            isOneToOne: false
            referencedRelation: "field_visits"
            referencedColumns: ["id"]
          },
        ]
      }
      field_visits: {
        Row: {
          activity_type: string
          checkin_accuracy: number | null
          checkin_at: string | null
          checkin_lat: number | null
          checkin_lng: number | null
          checkout_accuracy: number | null
          checkout_at: string | null
          checkout_lat: number | null
          checkout_lng: number | null
          city: string | null
          client_id: string | null
          company_id: string
          completed_at: string | null
          created_at: string
          created_by: string
          id: string
          notes: string
          producer_id: string | null
          producer_name: string
          purpose: string
          rtv_id: string
          rtv_name: string
          scheduled_for: string
          state: string | null
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activity_type?: string
          checkin_accuracy?: number | null
          checkin_at?: string | null
          checkin_lat?: number | null
          checkin_lng?: number | null
          checkout_accuracy?: number | null
          checkout_at?: string | null
          checkout_lat?: number | null
          checkout_lng?: number | null
          city?: string | null
          client_id?: string | null
          company_id: string
          completed_at?: string | null
          created_at?: string
          created_by: string
          id?: string
          notes?: string
          producer_id?: string | null
          producer_name: string
          purpose?: string
          rtv_id: string
          rtv_name: string
          scheduled_for: string
          state?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Update: {
          activity_type?: string
          checkin_accuracy?: number | null
          checkin_at?: string | null
          checkin_lat?: number | null
          checkin_lng?: number | null
          checkout_accuracy?: number | null
          checkout_at?: string | null
          checkout_lat?: number | null
          checkout_lng?: number | null
          city?: string | null
          client_id?: string | null
          company_id?: string
          completed_at?: string | null
          created_at?: string
          created_by?: string
          id?: string
          notes?: string
          producer_id?: string | null
          producer_name?: string
          purpose?: string
          rtv_id?: string
          rtv_name?: string
          scheduled_for?: string
          state?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "field_visits_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "company_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "field_visits_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          brand: string | null
          created_at: string
          id: string
          is_similar: boolean
          order_id: string
          package: string | null
          product_name: string
          proposal_item_id: string
          quantity: number
          unit: string
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          brand?: string | null
          created_at?: string
          id?: string
          is_similar?: boolean
          order_id: string
          package?: string | null
          product_name: string
          proposal_item_id: string
          quantity: number
          unit: string
          unit_price: number
        }
        Update: {
          brand?: string | null
          created_at?: string
          id?: string
          is_similar?: boolean
          order_id?: string
          package?: string | null
          product_name?: string
          proposal_item_id?: string
          quantity?: number
          unit?: string
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_proposal_item_id_fkey"
            columns: ["proposal_item_id"]
            isOneToOne: true
            referencedRelation: "proposal_items"
            referencedColumns: ["id"]
          },
        ]
      }
      order_receipt_items: {
        Row: {
          id: string
          order_item_id: string
          quantity: number
          receipt_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          order_item_id: string
          quantity: number
          receipt_id: string
        }
        Update: {
          id?: string
          order_item_id?: string
          quantity?: number
          receipt_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_receipt_items_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: false
            referencedRelation: "order_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_receipt_items_receipt_id_fkey"
            columns: ["receipt_id"]
            isOneToOne: false
            referencedRelation: "order_receipts"
            referencedColumns: ["id"]
          },
        ]
      }
      order_receipts: {
        Row: {
          created_by: string
          id: string
          note: string | null
          order_id: string
          received_at: string
        }
        ComputedFields: never
        Insert: {
          created_by: string
          id?: string
          note?: string | null
          order_id: string
          received_at?: string
        }
        Update: {
          created_by?: string
          id?: string
          note?: string | null
          order_id?: string
          received_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_receipts_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_status_history: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          order_id: string
          status: Database["public"]["Enums"]["order_status"]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          order_id: string
          status: Database["public"]["Enums"]["order_status"]
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          order_id?: string
          status?: Database["public"]["Enums"]["order_status"]
        }
        Relationships: [
          {
            foreignKeyName: "order_status_history_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          approval_decided_at: string | null
          approval_decided_by: string | null
          approval_note: string | null
          approval_status: string
          city: string
          company_id: string
          created_at: string
          delivery_address: string | null
          delivery_name: string | null
          delivery_reference: string | null
          delivery_type: Database["public"]["Enums"]["delivery_type"]
          desired_date: string | null
          id: string
          payment_method: string
          producer_id: string
          proposal_id: string
          request_id: string
          rtv_id: string
          state: string
          status: Database["public"]["Enums"]["order_status"]
          total: number
        }
        ComputedFields: never
        Insert: {
          approval_decided_at?: string | null
          approval_decided_by?: string | null
          approval_note?: string | null
          approval_status?: string
          city: string
          company_id: string
          created_at?: string
          delivery_address?: string | null
          delivery_name?: string | null
          delivery_reference?: string | null
          delivery_type: Database["public"]["Enums"]["delivery_type"]
          desired_date?: string | null
          id?: string
          payment_method: string
          producer_id: string
          proposal_id: string
          request_id: string
          rtv_id: string
          state: string
          status?: Database["public"]["Enums"]["order_status"]
          total: number
        }
        Update: {
          approval_decided_at?: string | null
          approval_decided_by?: string | null
          approval_note?: string | null
          approval_status?: string
          city?: string
          company_id?: string
          created_at?: string
          delivery_address?: string | null
          delivery_name?: string | null
          delivery_reference?: string | null
          delivery_type?: Database["public"]["Enums"]["delivery_type"]
          desired_date?: string | null
          id?: string
          payment_method?: string
          producer_id?: string
          proposal_id?: string
          request_id?: string
          rtv_id?: string
          state?: string
          status?: Database["public"]["Enums"]["order_status"]
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "orders_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_proposal_id_fkey"
            columns: ["proposal_id"]
            isOneToOne: true
            referencedRelation: "proposals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "quote_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          full_name: string
          id: string
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          full_name?: string
          id: string
          phone?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          full_name?: string
          id?: string
          phone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      properties: {
        Row: {
          address: string | null
          city: string
          created_at: string
          geometry: Json | null
          id: string
          latitude: number | null
          longitude: number | null
          name: string
          owner_id: string
          reference: string | null
          source_filename: string | null
          state: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          city: string
          created_at?: string
          geometry?: Json | null
          id?: string
          latitude?: number | null
          longitude?: number | null
          name: string
          owner_id: string
          reference?: string | null
          source_filename?: string | null
          state: string
        }
        Update: {
          address?: string | null
          city?: string
          created_at?: string
          geometry?: Json | null
          id?: string
          latitude?: number | null
          longitude?: number | null
          name?: string
          owner_id?: string
          reference?: string | null
          source_filename?: string | null
          state?: string
        }
        Relationships: []
      }
      proposal_items: {
        Row: {
          brand: string | null
          id: string
          is_similar: boolean
          offered_product_name: string
          package: string | null
          proposal_id: string
          quantity_offered: number
          request_item_id: string
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          brand?: string | null
          id?: string
          is_similar?: boolean
          offered_product_name: string
          package?: string | null
          proposal_id: string
          quantity_offered: number
          request_item_id: string
          unit_price: number
        }
        Update: {
          brand?: string | null
          id?: string
          is_similar?: boolean
          offered_product_name?: string
          package?: string | null
          proposal_id?: string
          quantity_offered?: number
          request_item_id?: string
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "proposal_items_proposal_id_fkey"
            columns: ["proposal_id"]
            isOneToOne: false
            referencedRelation: "proposals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proposal_items_request_item_id_fkey"
            columns: ["request_item_id"]
            isOneToOne: false
            referencedRelation: "quote_request_items"
            referencedColumns: ["id"]
          },
        ]
      }
      proposals: {
        Row: {
          approval_decided_at: string | null
          approval_decided_by: string | null
          approval_note: string | null
          approval_status: string
          company_id: string
          created_at: string
          delivery_days: number | null
          freight: number
          id: string
          notes: string | null
          payment_method: string
          payment_terms: string | null
          request_id: string
          rtv_id: string
          rtv_name: string
          status: Database["public"]["Enums"]["proposal_status"]
          updated_at: string
          valid_until: string | null
        }
        ComputedFields: never
        Insert: {
          approval_decided_at?: string | null
          approval_decided_by?: string | null
          approval_note?: string | null
          approval_status?: string
          company_id: string
          created_at?: string
          delivery_days?: number | null
          freight?: number
          id?: string
          notes?: string | null
          payment_method: string
          payment_terms?: string | null
          request_id: string
          rtv_id: string
          rtv_name?: string
          status?: Database["public"]["Enums"]["proposal_status"]
          updated_at?: string
          valid_until?: string | null
        }
        Update: {
          approval_decided_at?: string | null
          approval_decided_by?: string | null
          approval_note?: string | null
          approval_status?: string
          company_id?: string
          created_at?: string
          delivery_days?: number | null
          freight?: number
          id?: string
          notes?: string | null
          payment_method?: string
          payment_terms?: string | null
          request_id?: string
          rtv_id?: string
          rtv_name?: string
          status?: Database["public"]["Enums"]["proposal_status"]
          updated_at?: string
          valid_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "proposals_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proposals_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "quote_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      quote_request_items: {
        Row: {
          accepts_similar: boolean
          catalog_product_id: string | null
          id: string
          position: number
          preferred_brand: string | null
          product_name: string
          quantity: number
          request_id: string
          unit: string
        }
        ComputedFields: never
        Insert: {
          accepts_similar?: boolean
          catalog_product_id?: string | null
          id?: string
          position?: number
          preferred_brand?: string | null
          product_name: string
          quantity: number
          request_id: string
          unit: string
        }
        Update: {
          accepts_similar?: boolean
          catalog_product_id?: string | null
          id?: string
          position?: number
          preferred_brand?: string | null
          product_name?: string
          quantity?: number
          request_id?: string
          unit?: string
        }
        Relationships: [
          {
            foreignKeyName: "quote_request_items_catalog_product_id_fkey"
            columns: ["catalog_product_id"]
            isOneToOne: false
            referencedRelation: "catalog_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quote_request_items_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "quote_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      quote_request_suppliers: {
        Row: {
          assigned_rtv_id: string | null
          company_id: string
          created_at: string
          id: string
          request_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_rtv_id?: string | null
          company_id: string
          created_at?: string
          id?: string
          request_id: string
        }
        Update: {
          assigned_rtv_id?: string | null
          company_id?: string
          created_at?: string
          id?: string
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quote_request_suppliers_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quote_request_suppliers_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "quote_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      quote_requests: {
        Row: {
          city: string
          created_at: string
          delivery_address: string | null
          delivery_name: string | null
          delivery_reference: string | null
          delivery_type: Database["public"]["Enums"]["delivery_type"]
          desired_date: string | null
          expires_at: string
          id: string
          payment_methods: string[]
          producer_id: string
          producer_name: string
          property_id: string | null
          response_hours: number
          state: string
          status: Database["public"]["Enums"]["quote_status"]
        }
        ComputedFields: never
        Insert: {
          city: string
          created_at?: string
          delivery_address?: string | null
          delivery_name?: string | null
          delivery_reference?: string | null
          delivery_type: Database["public"]["Enums"]["delivery_type"]
          desired_date?: string | null
          expires_at: string
          id?: string
          payment_methods: string[]
          producer_id: string
          producer_name?: string
          property_id?: string | null
          response_hours: number
          state: string
          status?: Database["public"]["Enums"]["quote_status"]
        }
        Update: {
          city?: string
          created_at?: string
          delivery_address?: string | null
          delivery_name?: string | null
          delivery_reference?: string | null
          delivery_type?: Database["public"]["Enums"]["delivery_type"]
          desired_date?: string | null
          expires_at?: string
          id?: string
          payment_methods?: string[]
          producer_id?: string
          producer_name?: string
          property_id?: string | null
          response_hours?: number
          state?: string
          status?: Database["public"]["Enums"]["quote_status"]
        }
        Relationships: [
          {
            foreignKeyName: "quote_requests_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_city_potential: {
        Row: {
          area_ha: number
          city: string
          company_id: string
          state: string
          updated_at: string
          value_per_ha: number
        }
        ComputedFields: never
        Insert: {
          area_ha: number
          city: string
          company_id: string
          state: string
          updated_at?: string
          value_per_ha: number
        }
        Update: {
          area_ha?: number
          city?: string
          company_id?: string
          state?: string
          updated_at?: string
          value_per_ha?: number
        }
        Relationships: [
          {
            foreignKeyName: "sales_city_potential_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_records: {
        Row: {
          city: string
          client_id: string | null
          client_name: string
          company_id: string
          created_at: string
          created_by: string
          external_ref: string | null
          id: string
          liters: number
          product_line: string
          product_name: string
          rtv_user_id: string
          sold_on: string
          state: string
          value: number
        }
        ComputedFields: never
        Insert: {
          city: string
          client_id?: string | null
          client_name: string
          company_id: string
          created_at?: string
          created_by?: string
          external_ref?: string | null
          id?: string
          liters: number
          product_line?: string
          product_name: string
          rtv_user_id: string
          sold_on: string
          state: string
          value: number
        }
        Update: {
          city?: string
          client_id?: string | null
          client_name?: string
          company_id?: string
          created_at?: string
          created_by?: string
          external_ref?: string | null
          id?: string
          liters?: number
          product_line?: string
          product_name?: string
          rtv_user_id?: string
          sold_on?: string
          state?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "sales_records_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "company_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_records_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_targets: {
        Row: {
          company_id: string
          id: string
          period_end: string
          period_start: string
          rtv_user_id: string
          updated_at: string
          value: number
        }
        ComputedFields: never
        Insert: {
          company_id: string
          id?: string
          period_end: string
          period_start: string
          rtv_user_id: string
          updated_at?: string
          value: number
        }
        Update: {
          company_id?: string
          id?: string
          period_end?: string
          period_start?: string
          rtv_user_id?: string
          updated_at?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "sales_targets_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_movements: {
        Row: {
          created_at: string
          id: string
          kind: string
          note: string | null
          occurred_on: string
          owner_id: string
          product_name: string
          property_id: string | null
          property_name: string | null
          quantity: number
          unit: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          note?: string | null
          occurred_on?: string
          owner_id: string
          product_name: string
          property_id?: string | null
          property_name?: string | null
          quantity: number
          unit: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          note?: string | null
          occurred_on?: string
          owner_id?: string
          product_name?: string
          property_id?: string | null
          property_name?: string | null
          quantity?: number
          unit?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_company_invitation: {
        Args: { p_invitation_id: string }
        Returns: string
      }
      accept_proposal: { Args: { p_proposal_id: string }; Returns: string }
      account_kind_is: { Args: { p_kind: string }; Returns: boolean }
      add_field_visit_photo: {
        Args: { p_caption?: string; p_path: string; p_visit_id: string }
        Returns: string
      }
      assign_quote_representative: {
        Args: {
          p_company_id: string
          p_request_id: string
          p_rtv_user_id?: string
        }
        Returns: undefined
      }
      can_manage_company_clients: {
        Args: { p_company: string }
        Returns: boolean
      }
      can_manage_company_visits: {
        Args: { p_company: string }
        Returns: boolean
      }
      can_read_visit_photo: { Args: { p_name: string }; Returns: boolean }
      can_respond_company_quote: {
        Args: { p_company: string; p_request: string }
        Returns: boolean
      }
      can_write_visit_photo: { Args: { p_name: string }; Returns: boolean }
      cancel_company_invitation: {
        Args: { p_invitation_id: string }
        Returns: undefined
      }
      cancel_field_visit: { Args: { p_visit_id: string }; Returns: undefined }
      choose_account_profile: { Args: { p_kind: string }; Returns: string }
      company_client_candidates: {
        Args: { p_company_id: string }
        Returns: {
          city: string
          last_request_at: string
          producer_id: string
          producer_name: string
          state: string
        }[]
      }
      company_clients_list: {
        Args: { p_company_id: string }
        Returns: {
          assigned_rtv_id: string
          city: string
          client_id: string
          created_at: string
          last_request_at: string
          notes: string
          producer_id: string
          producer_name: string
          state: string
          updated_at: string
        }[]
      }
      company_request_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      company_role_allows: {
        Args: {
          p_company: string
          p_permission: string
          p_role: Database["public"]["Enums"]["company_role"]
        }
        Returns: boolean
      }
      create_quote_request: { Args: { p: Json }; Returns: string }
      decide_order_approval: {
        Args: { p_approve: boolean; p_note?: string; p_order_id: string }
        Returns: string
      }
      decide_proposal_approval: {
        Args: { p_approve: boolean; p_note?: string; p_proposal_id: string }
        Returns: string
      }
      finish_field_visit_position: {
        Args: {
          p_accuracy?: number
          p_lat?: number
          p_lng?: number
          p_visit_id: string
        }
        Returns: undefined
      }
      import_sales_records: {
        Args: { p_company: string; p_rows: Json }
        Returns: number
      }
      invite_company_member: {
        Args: {
          p_company_id: string
          p_email: string
          p_role: Database["public"]["Enums"]["company_role"]
          p_title?: string
        }
        Returns: string
      }
      manage_company_member: {
        Args: {
          p_member_id: string
          p_remove?: boolean
          p_role?: Database["public"]["Enums"]["company_role"]
          p_title?: string
        }
        Returns: undefined
      }
      my_company_invitations: {
        Args: Record<PropertyKey, never>
        Returns: {
          company_name: string
          expires_at: string
          id: string
          role: Database["public"]["Enums"]["company_role"]
          title: string
        }[]
      }
      owned_request_ids: { Args: Record<PropertyKey, never>; Returns: string[] }
      proposal_needs_approval: {
        Args: { p_company: string; p_user: string }
        Returns: boolean
      }
      readable_company_supplier_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      register_order_receipt: {
        Args: { p_items: Json; p_note?: string; p_order_id: string }
        Returns: string
      }
      register_stock_movement: {
        Args: {
          p_kind: string
          p_note: string
          p_occurred_on: string
          p_product_name: string
          p_property_id: string
          p_quantity: number
          p_unit: string
        }
        Returns: string
      }
      remove_company_client: {
        Args: { p_client_id: string }
        Returns: undefined
      }
      remove_field_visit_photo: {
        Args: { p_photo_id: string }
        Returns: string
      }
      remove_stock_movement: {
        Args: { p_movement_id: string }
        Returns: undefined
      }
      sales_panel_data: {
        Args: { p_company: string; p_end: string; p_start: string }
        Returns: Json
      }
      save_company_client: {
        Args: {
          p_assigned_rtv_id?: string
          p_company_id: string
          p_notes?: string
          p_producer_id: string
        }
        Returns: string
      }
      save_field_visit_report: {
        Args: {
          p_checklist: Json
          p_complete?: boolean
          p_notes: string
          p_visit_id: string
        }
        Returns: undefined
      }
      schedule_field_activity: {
        Args: {
          p_activity_type: string
          p_client_id: string
          p_company_id: string
          p_purpose?: string
          p_rtv_id?: string
          p_scheduled_for: string
          p_title: string
        }
        Returns: string
      }
      schedule_field_visit: {
        Args: {
          p_client_id: string
          p_purpose?: string
          p_rtv_id?: string
          p_scheduled_for: string
        }
        Returns: string
      }
      set_company_member_period: {
        Args: { p_ends_on?: string; p_member_id: string; p_starts_on: string }
        Returns: undefined
      }
      set_company_role_permission: {
        Args: {
          p_allowed: boolean
          p_company_id: string
          p_permission: string
          p_role: Database["public"]["Enums"]["company_role"]
        }
        Returns: undefined
      }
      set_member_hierarchy: {
        Args: {
          p_leader_member_id?: string
          p_level_id?: string
          p_member_id: string
        }
        Returns: undefined
      }
      set_member_price_autonomy: {
        Args: { p_autonomy: boolean; p_member_id: string }
        Returns: undefined
      }
      set_sales_city_potential: {
        Args: {
          p_area_ha: number
          p_city: string
          p_company: string
          p_state: string
          p_value_per_ha: number
        }
        Returns: undefined
      }
      set_sales_target: {
        Args: {
          p_company: string
          p_end: string
          p_rtv: string
          p_start: string
          p_value: number
        }
        Returns: undefined
      }
      start_field_visit: {
        Args: {
          p_accuracy?: number
          p_lat?: number
          p_lng?: number
          p_visit_id: string
        }
        Returns: string
      }
      stock_balance: {
        Args: { p_owner: string; p_product: string; p_unit: string }
        Returns: number
      }
      submit_proposal: { Args: { p: Json }; Returns: string }
      update_company_client_notes: {
        Args: { p_client_id: string; p_notes?: string }
        Returns: undefined
      }
      update_field_visit: {
        Args: {
          p_purpose?: string
          p_rtv_id?: string
          p_scheduled_for: string
          p_visit_id: string
        }
        Returns: undefined
      }
      update_order_status: {
        Args: {
          p_note?: string
          p_order_id: string
          p_status: Database["public"]["Enums"]["order_status"]
        }
        Returns: Database["public"]["Enums"]["order_status"]
      }
      user_admin_company_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      user_area_manager_company_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      user_catalog_manager_company_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      user_company_ids: { Args: Record<PropertyKey, never>; Returns: string[] }
      user_order_company_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      visit_rtv_name: {
        Args: { p_company: string; p_user: string }
        Returns: string
      }
    }
    Enums: {
      company_role:
        | "administrador"
        | "gestor"
        | "representante"
        | "cliente"
        | "logistica"
      delivery_type: "propriedade" | "endereco" | "retirada" | "deposito"
      order_status:
        | "confirmado"
        | "em_separacao"
        | "expedido"
        | "disponivel_retirada"
        | "entregue_parcial"
        | "entregue"
        | "cancelado"
      proposal_status: "enviada" | "aceita" | "nao_escolhida"
      quote_status: "aberta" | "aceita" | "cancelada"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      company_role: [
        "administrador",
        "gestor",
        "representante",
        "cliente",
        "logistica",
      ],
      delivery_type: ["propriedade", "endereco", "retirada", "deposito"],
      order_status: [
        "confirmado",
        "em_separacao",
        "expedido",
        "disponivel_retirada",
        "entregue_parcial",
        "entregue",
        "cancelado",
      ],
      proposal_status: ["enviada", "aceita", "nao_escolhida"],
      quote_status: ["aberta", "aceita", "cancelada"],
    },
  },
} as const
