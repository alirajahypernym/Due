-- Schema of the production database at API v0.0.28 (legacy/DueAppApi-rpc
-- migrations 001-115, schema only, no data). Used by tests of the migrator.
--
-- PostgreSQL database dump
--


-- Dumped from database version 17.12
-- Dumped by pg_dump version 17.12

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: numeric; Type: COLLATION; Schema: public; Owner: -
--

CREATE COLLATION public."numeric" (provider = icu, locale = 'en-u-kn');


--
-- Name: pgcrypto; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;


--
-- Name: EXTENSION pgcrypto; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION pgcrypto IS 'cryptographic functions';


--
-- Name: entity_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.entity_type AS ENUM (
    'PERSON',
    'ORGANIZATION'
);


--
-- Name: feature_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.feature_status AS ENUM (
    'NONE',
    'PENDING',
    'ENABLED',
    'DISABLED'
);


--
-- Name: key_issue_risk_rating; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.key_issue_risk_rating AS ENUM (
    'LOW',
    'MEDIUM',
    'HIGH'
);


--
-- Name: project_key_issue_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.project_key_issue_status AS ENUM (
    'NEW',
    'INTERNAL_REVIEW',
    'REVIEWED',
    'CLIENT_REVIEWED',
    'CLIENT_APPROVED'
);


--
-- Name: question_scope; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.question_scope AS ENUM (
    'PROJECT_DETAILS',
    'DEFINED_TERM',
    'DOCUMENT_REVIEW'
);


--
-- Name: task_priority_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.task_priority_enum AS ENUM (
    'MEDIUM',
    'HIGH',
    'LOW'
);


--
-- Name: task_status_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.task_status_enum AS ENUM (
    'TODO',
    'IN_PROGRESS',
    'DONE',
    'ARCHIVED'
);


--
-- Name: todo_task_priority; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.todo_task_priority AS ENUM (
    'P1',
    'P2',
    'P3',
    'P4'
);


--
-- Name: todo_task_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.todo_task_status AS ENUM (
    'TODO',
    'IN_PROGRESS',
    'DONE'
);


--
-- Name: user_active_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.user_active_status AS ENUM (
    'ACTIVE',
    'INACTIVE',
    'INVITED'
);


--
-- Name: user_document_assignment; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.user_document_assignment AS ENUM (
    'REVIEWER'
);


--
-- Name: user_organization_role; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.user_organization_role AS ENUM (
    'OWNER',
    'ADMIN',
    'MEMBER',
    'VENDOR',
    'CLIENT'
);


--
-- Name: user_project_role; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.user_project_role AS ENUM (
    'MANAGER',
    'REVIEWER',
    'ASSISTANT'
);


--
-- Name: user_role; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.user_role AS ENUM (
    'ADMIN',
    'USER'
);


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: access_control_log_entries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.access_control_log_entries (
    id character varying(255) NOT NULL,
    user_id character varying(255) NOT NULL,
    user_email character varying(255) NOT NULL,
    organization_id character varying(255) NOT NULL,
    action text NOT NULL,
    action_timestamp timestamp without time zone NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: ai_assistant_chat_messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ai_assistant_chat_messages (
    id text DEFAULT gen_random_uuid() NOT NULL,
    sender text NOT NULL,
    sender_id text NOT NULL,
    sender_name text NOT NULL,
    body text NOT NULL,
    chat_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: ai_assistant_chats; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ai_assistant_chats (
    id text DEFAULT gen_random_uuid() NOT NULL,
    document_id text NOT NULL,
    project_id text NOT NULL,
    organization_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: collection_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.collection_items (
    collection_id character varying(255) NOT NULL,
    question_id character varying(255) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: contact_messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.contact_messages (
    id character varying(255) DEFAULT gen_random_uuid() NOT NULL,
    name character varying(255) NOT NULL,
    email character varying(255) NOT NULL,
    message text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: data_room_activity_entries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.data_room_activity_entries (
    id text NOT NULL,
    user_id text,
    user_email text,
    project_id text,
    document_id text,
    directory_id text,
    organization_id text,
    project_name text,
    document_name text,
    directory_name text,
    action text,
    action_timestamp timestamp without time zone,
    action_duration bigint,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: data_room_directories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.data_room_directories (
    id character varying(255) DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL COLLATE public."numeric",
    parent_id character varying(255),
    creator_id character varying(255) NOT NULL,
    project_id character varying(255) NOT NULL,
    organization_id character varying(255) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    ref text,
    full_path text,
    id_path text
);


--
-- Name: data_room_index_files; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.data_room_index_files (
    id text DEFAULT gen_random_uuid() NOT NULL,
    s3_object_key text NOT NULL,
    file_name text NOT NULL,
    project_id character varying NOT NULL,
    organization_id character varying NOT NULL,
    uploaded_by character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: data_room_item_permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.data_room_item_permissions (
    id text DEFAULT gen_random_uuid() NOT NULL,
    item_id text NOT NULL,
    item_type character varying(20) NOT NULL,
    user_id text NOT NULL,
    project_id text NOT NULL,
    organization_id text NOT NULL,
    permission_level character varying(20) NOT NULL,
    granted_by text NOT NULL,
    granted_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    CONSTRAINT data_room_item_permissions_item_type_check CHECK (((item_type)::text = ANY ((ARRAY['document'::character varying, 'directory'::character varying])::text[]))),
    CONSTRAINT data_room_item_permissions_permission_level_check CHECK (((permission_level)::text = ANY ((ARRAY['read'::character varying, 'edit'::character varying, 'full'::character varying])::text[])))
);


--
-- Name: data_room_item_permissions_effective; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.data_room_item_permissions_effective (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    item_id text NOT NULL,
    item_type character varying(20) NOT NULL,
    user_id text NOT NULL,
    project_id text NOT NULL,
    permission_source character varying(20) NOT NULL,
    source_item_id text,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);


--
-- Name: document_types; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.document_types (
    id character varying(255) DEFAULT gen_random_uuid() NOT NULL,
    name character varying(255) NOT NULL,
    display_name character varying(255) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: documents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.documents (
    id character varying(255) DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL COLLATE public."numeric",
    type character varying(255) DEFAULT 'OTHER'::character varying NOT NULL,
    object_key character varying(1024) NOT NULL,
    file_size bigint NOT NULL,
    creator_id character varying(255) NOT NULL,
    project_id character varying(255) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    directory_id character varying(255),
    review_status character varying(255) DEFAULT 'TO_BE_REVIEWED'::character varying NOT NULL,
    ocr_job_id text,
    ocr_job_status text,
    ocr_object_key text,
    ref text,
    ai_assistant_feature_status public.feature_status DEFAULT 'NONE'::public.feature_status NOT NULL,
    content_type text,
    extension text,
    full_path text,
    knowledge_base_indexed boolean DEFAULT false NOT NULL,
    source_document_set_id integer,
    source_document_set_document_id integer,
    id_path text
);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id character varying(255) DEFAULT gen_random_uuid() NOT NULL,
    name character varying(255) NOT NULL,
    email character varying(255) NOT NULL,
    password_hash character varying(255),
    active_status public.user_active_status DEFAULT 'INACTIVE'::public.user_active_status NOT NULL,
    email_confirmed boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    role public.user_role DEFAULT 'USER'::public.user_role NOT NULL,
    google_id character varying(255),
    active_organization_id text,
    original_email text
);


--
-- Name: data_room_items; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.data_room_items AS
 WITH creator_names AS (
         SELECT users.id,
            users.name
           FROM public.users
          WHERE (users.deleted_at IS NULL)
        ), doc_types AS (
         SELECT document_types.id,
            document_types.display_name AS name
           FROM public.document_types
          WHERE (document_types.deleted_at IS NULL)
        )
 SELECT dir.id,
    dir.name,
    dir.creator_id,
    dir.project_id,
    dir.created_at,
    dir.updated_at,
    dir.deleted_at,
    dir.ref,
    dir.id_path,
    'directory'::text AS item_type,
    dir.parent_id AS directory_id,
    dir.organization_id,
    NULL::character varying AS object_key,
    NULL::bigint AS file_size,
    NULL::character varying AS type,
    NULL::text AS content_type,
    NULL::text AS extension,
    0 AS child_count,
    NULL::text AS ocr_job_status,
    cn.name AS creator_name,
    'Folder'::character varying AS type_name
   FROM (public.data_room_directories dir
     LEFT JOIN creator_names cn ON (((cn.id)::text = (dir.creator_id)::text)))
  WHERE (dir.deleted_at IS NULL)
UNION ALL
 SELECT doc.id,
    doc.name,
    doc.creator_id,
    doc.project_id,
    doc.created_at,
    doc.updated_at,
    doc.deleted_at,
    doc.ref,
    doc.id_path,
    'document'::text AS item_type,
    doc.directory_id,
    NULL::character varying AS organization_id,
    doc.object_key,
    doc.file_size,
    doc.type,
    doc.content_type,
    doc.extension,
    0 AS child_count,
    doc.ocr_job_status,
    cn.name AS creator_name,
    dt.name AS type_name
   FROM ((public.documents doc
     LEFT JOIN creator_names cn ON (((cn.id)::text = (doc.creator_id)::text)))
     LEFT JOIN doc_types dt ON (((dt.id)::text = (doc.type)::text)))
  WHERE (doc.deleted_at IS NULL);


--
-- Name: document_set_documents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.document_set_documents (
    id integer NOT NULL,
    name text NOT NULL,
    description text,
    object_key text NOT NULL,
    file_size bigint NOT NULL,
    content_type text NOT NULL,
    extension text NOT NULL,
    document_set_id integer NOT NULL,
    organization_id text NOT NULL,
    creator_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    document_set_version_id integer NOT NULL
);


--
-- Name: document_set_documents_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.document_set_documents_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: document_set_documents_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.document_set_documents_id_seq OWNED BY public.document_set_documents.id;


--
-- Name: document_set_owners; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.document_set_owners (
    document_set_id integer NOT NULL,
    user_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: document_set_versions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.document_set_versions (
    id integer NOT NULL,
    version integer NOT NULL,
    document_set_id integer NOT NULL,
    organization_id text NOT NULL,
    creator_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: document_set_versions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.document_set_versions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: document_set_versions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.document_set_versions_id_seq OWNED BY public.document_set_versions.id;


--
-- Name: document_sets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.document_sets (
    id integer NOT NULL,
    name text NOT NULL,
    description text,
    documents_count integer,
    latest_version integer NOT NULL,
    organization_id text NOT NULL,
    creator_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    review_date timestamp with time zone
);


--
-- Name: document_sets_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.document_sets_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: document_sets_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.document_sets_id_seq OWNED BY public.document_sets.id;


--
-- Name: document_upload_progress; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.document_upload_progress (
    id text NOT NULL,
    document_name text NOT NULL,
    document_id text NOT NULL,
    project_id text NOT NULL,
    organization_id text NOT NULL,
    uploaded_by_id text NOT NULL,
    upload_state text NOT NULL,
    object_key text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    CONSTRAINT document_upload_progress_id_check CHECK ((id <> ''::text))
);


--
-- Name: email_jobs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.email_jobs (
    id text NOT NULL,
    recipient_email character varying(255) NOT NULL,
    recipient_name character varying(255),
    subject text NOT NULL,
    html_content text NOT NULL,
    sender_name character varying(255) DEFAULT 'Due'::character varying,
    status character varying(20) DEFAULT 'pending'::character varying,
    priority integer DEFAULT 5,
    max_retries integer DEFAULT 3,
    retry_count integer DEFAULT 0,
    error_message text,
    scheduled_at timestamp without time zone DEFAULT now(),
    processed_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now(),
    updated_at timestamp without time zone DEFAULT now()
);


--
-- Name: entities; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.entities (
    id character varying(255) DEFAULT gen_random_uuid() NOT NULL,
    name character varying(255) NOT NULL,
    type public.entity_type NOT NULL,
    acting_role character varying(255) NOT NULL,
    reg_address character varying(512) NOT NULL,
    region character varying(255) DEFAULT 'OTHER'::character varying NOT NULL,
    company_number character varying(255),
    abn character varying(255),
    arbn character varying(255),
    trust_name character varying(255),
    trust_abn character varying(255),
    creator_id character varying(255) NOT NULL,
    project_id character varying(255) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    title text
);


--
-- Name: form_values; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.form_values (
    id character varying(255) DEFAULT gen_random_uuid() NOT NULL,
    ref character varying(1024) NOT NULL,
    value jsonb NOT NULL,
    user_id character varying(255) NOT NULL,
    question_id character varying(255),
    project_id character varying(255) NOT NULL,
    document_id character varying(255),
    template_id character varying(255),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: group_roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.group_roles (
    group_id character varying(255) NOT NULL,
    role_id character varying(255) NOT NULL
);


--
-- Name: groups; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.groups (
    id character varying(255) NOT NULL,
    name character varying(255) NOT NULL,
    description text,
    is_system_group boolean,
    is_primary_group boolean,
    organization_id character varying(255) NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: key_issue_document_types; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.key_issue_document_types (
    key_issue_id character varying(255) NOT NULL,
    document_type_id character varying(255) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: key_issues; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.key_issues (
    id character varying(255) DEFAULT gen_random_uuid() NOT NULL,
    title character varying(255) NOT NULL,
    content character varying(2048),
    recommendation_title character varying(255),
    recommendation character varying(2048),
    risk_rating public.key_issue_risk_rating NOT NULL,
    system_key_issue boolean DEFAULT false NOT NULL,
    owner_id character varying(255),
    organization_id character varying(255),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    suggestion_conditions jsonb DEFAULT '[]'::jsonb NOT NULL
);


--
-- Name: logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.logs (
    id integer NOT NULL,
    level character varying(10) NOT NULL,
    message text NOT NULL,
    source character varying(255) NOT NULL,
    metadata jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: logs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.logs_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: logs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.logs_id_seq OWNED BY public.logs.id;


--
-- Name: organizations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.organizations (
    id character varying(255) DEFAULT gen_random_uuid() NOT NULL,
    name character varying(255) NOT NULL,
    slug character varying(255) NOT NULL,
    owner_id character varying(255) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    pricing_plan character varying(255) DEFAULT 'FREE'::character varying NOT NULL,
    num_seats integer DEFAULT 1 NOT NULL,
    max_num_seats integer DEFAULT 10 NOT NULL,
    stripe_customer_id character varying(255),
    subscription_id character varying(255),
    logo text,
    brand_color text DEFAULT '#3367D5'::text,
    has_access_to_all_features boolean DEFAULT false
);


--
-- Name: permission_roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.permission_roles (
    permission_id character varying(255) NOT NULL,
    role_id character varying(255) NOT NULL
);


--
-- Name: permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.permissions (
    id character varying(255) NOT NULL,
    name character varying(255) NOT NULL,
    description text,
    is_system_permission boolean,
    is_primary_permission boolean,
    resource_type character varying(255) NOT NULL,
    resource_instance character varying(255) NOT NULL,
    action character varying(255) NOT NULL,
    effect character varying(255) NOT NULL,
    organization_id character varying(255) NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: project_alerts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_alerts (
    id text NOT NULL,
    severity text NOT NULL,
    title text NOT NULL,
    description text NOT NULL,
    seen boolean DEFAULT false NOT NULL,
    project_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    CONSTRAINT project_alerts_id_check CHECK ((id <> ''::text))
);


--
-- Name: project_applicable_laws; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_applicable_laws (
    id integer NOT NULL,
    name text NOT NULL,
    display_name text NOT NULL,
    project_id text NOT NULL,
    organization_id text NOT NULL,
    creator_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: project_applicable_laws_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.project_applicable_laws_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: project_applicable_laws_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.project_applicable_laws_id_seq OWNED BY public.project_applicable_laws.id;


--
-- Name: project_document_sets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_document_sets (
    project_id text NOT NULL,
    document_set_id integer NOT NULL,
    creator_id text NOT NULL,
    organization_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    document_set_version_id integer,
    document_set_version_number integer
);


--
-- Name: project_key_issue_comments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_key_issue_comments (
    id text NOT NULL,
    comment text NOT NULL,
    project_key_issue_id text NOT NULL,
    project_id text NOT NULL,
    commenter_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    CONSTRAINT project_key_issue_comments_id_check CHECK ((id <> ''::text))
);


--
-- Name: project_key_issue_documents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_key_issue_documents (
    id character varying(255) DEFAULT gen_random_uuid() NOT NULL,
    project_key_issue_id character varying(255) NOT NULL,
    document_id character varying(255) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: project_key_issues; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_key_issues (
    id character varying(255) DEFAULT gen_random_uuid() NOT NULL,
    status public.project_key_issue_status NOT NULL,
    key_issue_id character varying(255) NOT NULL,
    project_id character varying(255) NOT NULL,
    owner_id character varying(255) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    document_id character varying(255) DEFAULT NULL::character varying,
    scope character varying(255) DEFAULT 'PROJECT'::character varying NOT NULL,
    reference integer,
    event text,
    critical_success_factors text,
    category text,
    causes text,
    controls text,
    consequences text,
    maximum_possible_loss_currency text,
    maximum_possible_loss_amount text,
    maximum_probable_loss_currency text,
    maximum_probable_loss_amount text,
    key_risk_indicators text,
    residual_risk text,
    review_date timestamp without time zone,
    tolerance text,
    owners text[],
    type_of_insurance text[]
);


--
-- Name: project_questionnaire_sets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_questionnaire_sets (
    project_id text NOT NULL,
    questionnaire_set_id integer NOT NULL,
    questionnaire_set_version_id integer NOT NULL,
    questionnaire_set_version_number integer NOT NULL,
    creator_id text NOT NULL,
    organization_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    status text DEFAULT 'IN_PROGRESS'::text NOT NULL
);


--
-- Name: project_rfi_report_template; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_rfi_report_template (
    project_id text NOT NULL,
    template_id text NOT NULL,
    organization_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    status text
);


--
-- Name: project_roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_roles (
    id character varying(255) DEFAULT gen_random_uuid() NOT NULL,
    name character varying(255) NOT NULL,
    display_name character varying(255) NOT NULL,
    project_id character varying(255) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    access_level text DEFAULT 'view_only'::text NOT NULL
);


--
-- Name: project_templates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_templates (
    project_id character varying(255) NOT NULL,
    template_id character varying(255) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: projects; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.projects (
    id character varying(255) DEFAULT gen_random_uuid() NOT NULL,
    name character varying(255) NOT NULL,
    slug character varying(255) NOT NULL,
    industry_sector character varying(255),
    transaction_type character varying(255),
    client_role character varying(255),
    creator_id character varying(255) NOT NULL,
    organization_id character varying(255) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    knowledge_base_id text,
    knowledge_base_data_source_id text,
    ai_assistant_status text DEFAULT 'NONE'::text NOT NULL,
    description text,
    review_date timestamp with time zone,
    due_date timestamp with time zone DEFAULT now(),
    onboarding_description text,
    assessment_type text,
    icon text,
    cover_image_key text
);


--
-- Name: question_choices; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.question_choices (
    id character varying(255) DEFAULT gen_random_uuid() NOT NULL,
    name character varying(255) NOT NULL,
    description character varying(2048),
    "order" bigint NOT NULL,
    other boolean NOT NULL,
    question_id character varying(255) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: questionnaire_set_owners; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.questionnaire_set_owners (
    questionnaire_set_id integer NOT NULL,
    user_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: questionnaire_set_questionnaires; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.questionnaire_set_questionnaires (
    id integer NOT NULL,
    name text NOT NULL,
    description text,
    object_key text NOT NULL,
    file_size bigint NOT NULL,
    content_type text NOT NULL,
    extension text NOT NULL,
    questionnaire_set_id integer NOT NULL,
    organization_id text NOT NULL,
    creator_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    questionnaire_set_version_id integer NOT NULL
);


--
-- Name: questionnaire_set_questions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.questionnaire_set_questions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: questionnaire_set_questions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.questionnaire_set_questions_id_seq OWNED BY public.questionnaire_set_questionnaires.id;


--
-- Name: questionnaire_set_versions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.questionnaire_set_versions (
    id integer NOT NULL,
    version integer NOT NULL,
    questionnaire_set_id integer NOT NULL,
    organization_id text NOT NULL,
    creator_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: questionnaire_set_versions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.questionnaire_set_versions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: questionnaire_set_versions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.questionnaire_set_versions_id_seq OWNED BY public.questionnaire_set_versions.id;


--
-- Name: questionnaire_sets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.questionnaire_sets (
    id integer NOT NULL,
    name text NOT NULL,
    description text,
    questionnaires_count integer,
    latest_version integer NOT NULL,
    organization_id text NOT NULL,
    creator_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    review_date timestamp with time zone
);


--
-- Name: questionnaire_sets_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.questionnaire_sets_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: questionnaire_sets_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.questionnaire_sets_id_seq OWNED BY public.questionnaire_sets.id;


--
-- Name: questions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.questions (
    id character varying(255) DEFAULT gen_random_uuid() NOT NULL,
    type character varying(255) NOT NULL,
    question character varying(255) NOT NULL,
    description character varying(2048),
    system_question boolean DEFAULT false NOT NULL,
    creator_id character varying(255),
    organization_id character varying(255),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    scope public.question_scope DEFAULT 'DOCUMENT_REVIEW'::public.question_scope NOT NULL
);


--
-- Name: report_chapters; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.report_chapters (
    id character varying(255) DEFAULT gen_random_uuid() NOT NULL,
    name character varying(255) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: report_comments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.report_comments (
    id text NOT NULL,
    comment text NOT NULL,
    template_id text NOT NULL,
    document_id text,
    project_id text NOT NULL,
    commenter_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    CONSTRAINT report_comments_id_check CHECK ((id <> ''::text))
);


--
-- Name: resource_type_actions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.resource_type_actions (
    id character varying(255) NOT NULL,
    resource_type_id character varying(255) NOT NULL,
    name character varying(255) NOT NULL,
    display_name character varying(255) NOT NULL,
    description text,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: resource_type_group_resource_types; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.resource_type_group_resource_types (
    resource_type_group_id character varying(255) NOT NULL,
    resource_type_id character varying(255) NOT NULL
);


--
-- Name: resource_type_groups; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.resource_type_groups (
    id character varying(255) NOT NULL,
    name character varying(255) NOT NULL,
    display_name character varying(255) NOT NULL,
    description text,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: resource_types; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.resource_types (
    id character varying(255) NOT NULL,
    name character varying(255) NOT NULL,
    display_name character varying(255) NOT NULL,
    description text,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: rfi_assigned_users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.rfi_assigned_users (
    rfi_id text NOT NULL,
    user_id text NOT NULL
);


--
-- Name: rfi_auto_answer_job_status; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.rfi_auto_answer_job_status (
    id text NOT NULL,
    status text NOT NULL,
    seen boolean DEFAULT false NOT NULL,
    project_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by_id text,
    CONSTRAINT rfi_auto_answer_job_status_id_check CHECK ((id <> ''::text))
);


--
-- Name: rfi_index_files; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.rfi_index_files (
    id text NOT NULL,
    s3_object_key text NOT NULL,
    file_name text NOT NULL,
    project_id text NOT NULL,
    organization_id text NOT NULL,
    uploaded_by text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    CONSTRAINT rfi_index_files_id_check CHECK ((id <> ''::text))
);


--
-- Name: rfi_related_documents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.rfi_related_documents (
    id text NOT NULL,
    rfi_id text NOT NULL,
    document_id text NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: rfi_response_citations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.rfi_response_citations (
    id text NOT NULL,
    text_content text NOT NULL,
    response_id text NOT NULL,
    document_id text NOT NULL,
    project_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    CONSTRAINT rfi_response_citations_id_check CHECK ((id <> ''::text))
);


--
-- Name: rfi_responses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.rfi_responses (
    id text NOT NULL,
    rfi_id text NOT NULL,
    respondent_id text NOT NULL,
    response text,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    deleted_at timestamp with time zone,
    visibility text DEFAULT 'PUBLIC'::text NOT NULL,
    is_comment boolean DEFAULT false
);


--
-- Name: rfis; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.rfis (
    id text NOT NULL,
    title text NOT NULL,
    description text,
    status character varying(255),
    created_by_id text NOT NULL,
    project_id text NOT NULL,
    organization_id text NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    deleted_at timestamp with time zone,
    categories jsonb DEFAULT '[]'::jsonb NOT NULL,
    number integer DEFAULT 1 NOT NULL,
    priority text DEFAULT 'LOW'::text NOT NULL,
    accepted_answer_id text,
    assessment_criteria text,
    accepted_answer_meets_criteria text,
    accepted_answer_risk_rating text,
    accepted_answer_weight numeric(5,2),
    accepted_answer_notes text,
    accepted_answer_recommendation text,
    source_questionnaire_set_id integer,
    source_questionnaire_set_questionnaire_id integer,
    question_bank_question_id text,
    imported_from_template_id text,
    subcategories jsonb DEFAULT '[]'::jsonb NOT NULL
);


--
-- Name: roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.roles (
    id character varying(255) NOT NULL,
    name character varying(255) NOT NULL,
    description text,
    is_system_role boolean,
    is_primary_role boolean,
    organization_id character varying(255) NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sessions (
    id character varying(255) DEFAULT gen_random_uuid() NOT NULL,
    user_id character varying(255) NOT NULL,
    refresh_token character varying(1024) NOT NULL,
    expiration_date timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: supplier_certificates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.supplier_certificates (
    id integer NOT NULL,
    supplier_id integer NOT NULL,
    certificate_type text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: supplier_certificates_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.supplier_certificates_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: supplier_certificates_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.supplier_certificates_id_seq OWNED BY public.supplier_certificates.id;


--
-- Name: supplier_relationships; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.supplier_relationships (
    id integer NOT NULL,
    supplier_id integer NOT NULL,
    parent_supplier_id integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    CONSTRAINT supplier_no_self_reference CHECK ((supplier_id <> parent_supplier_id))
);


--
-- Name: supplier_relationships_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.supplier_relationships_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: supplier_relationships_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.supplier_relationships_id_seq OWNED BY public.supplier_relationships.id;


--
-- Name: suppliers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.suppliers (
    id integer NOT NULL,
    vendor_id integer NOT NULL,
    name character varying(255) NOT NULL,
    email character varying(255) NOT NULL,
    address text,
    materials text,
    workforce_size integer,
    parent_supplier_id integer,
    organization_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    goods text,
    user_id text,
    root_vendor_id integer DEFAULT 0 NOT NULL
);


--
-- Name: suppliers_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.suppliers_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: suppliers_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.suppliers_id_seq OWNED BY public.suppliers.id;


--
-- Name: task_assignees; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.task_assignees (
    task_id integer NOT NULL,
    user_id text NOT NULL
);


--
-- Name: task_documents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.task_documents (
    task_id integer NOT NULL,
    document_id text NOT NULL
);


--
-- Name: task_key_issues; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.task_key_issues (
    task_id integer NOT NULL,
    project_key_issue_id text NOT NULL
);


--
-- Name: tasks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tasks (
    id integer NOT NULL,
    title text NOT NULL,
    description text,
    priority public.task_priority_enum NOT NULL,
    status public.task_status_enum NOT NULL,
    due_date timestamp without time zone,
    project_id text NOT NULL,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: tasks_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.tasks_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: tasks_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.tasks_id_seq OWNED BY public.tasks.id;


--
-- Name: template_document_types; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.template_document_types (
    id character varying(255) DEFAULT gen_random_uuid() NOT NULL,
    template_id character varying(255) NOT NULL,
    document_type_id character varying(255) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    link character varying(255) DEFAULT 'DIRECT_LINK'::character varying NOT NULL
);


--
-- Name: template_report_chapters; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.template_report_chapters (
    template_id character varying(255) NOT NULL,
    report_chapter_id character varying(255) NOT NULL
);


--
-- Name: templates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.templates (
    id character varying(255) DEFAULT gen_random_uuid() NOT NULL,
    name character varying(255) NOT NULL,
    content jsonb,
    system_template boolean DEFAULT false NOT NULL,
    creator_id character varying(255),
    organization_id character varying(255),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    priority integer DEFAULT 0 NOT NULL,
    slug character varying(1024),
    version smallint DEFAULT 1 NOT NULL,
    pages jsonb,
    theme jsonb,
    clone_source character varying(255)
);


--
-- Name: todo_task_comments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.todo_task_comments (
    id character varying(255) DEFAULT gen_random_uuid() NOT NULL,
    comment character varying(2048) NOT NULL,
    user_id character varying(255) NOT NULL,
    task_id character varying(255) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: todo_tasks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.todo_tasks (
    id character varying(255) DEFAULT gen_random_uuid() NOT NULL,
    title character varying(255) NOT NULL,
    description character varying(2048),
    status public.todo_task_status DEFAULT 'TODO'::public.todo_task_status NOT NULL,
    due_date timestamp with time zone,
    priority public.todo_task_priority DEFAULT 'P4'::public.todo_task_priority NOT NULL,
    creator_id character varying(255) NOT NULL,
    project_id character varying(255),
    organization_id character varying(255) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: transaction_type_templates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.transaction_type_templates (
    id character varying(255) DEFAULT gen_random_uuid() NOT NULL,
    transaction_type character varying(255) NOT NULL,
    template_id character varying(255) NOT NULL,
    organization_id character varying(255),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: user_document_assignments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_document_assignments (
    user_id character varying(255) NOT NULL,
    document_id character varying(255) NOT NULL,
    assignment public.user_document_assignment DEFAULT 'REVIEWER'::public.user_document_assignment NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    assigned_by text,
    project_id text
);


--
-- Name: user_groups; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_groups (
    user_id character varying(255) NOT NULL,
    group_id character varying(255) NOT NULL
);


--
-- Name: user_notification_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_notification_settings (
    id text NOT NULL,
    alert_level text DEFAULT 'everything'::text NOT NULL,
    alert_methods text[] DEFAULT ARRAY['email'::text] NOT NULL,
    own_activity_alerts boolean DEFAULT false NOT NULL,
    user_id text NOT NULL,
    CONSTRAINT user_notification_settings_id_check CHECK ((id <> ''::text))
);


--
-- Name: user_organization_roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_organization_roles (
    user_id character varying(255) NOT NULL,
    organization_id character varying(255) NOT NULL,
    role public.user_organization_role DEFAULT 'OWNER'::public.user_organization_role NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: user_permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_permissions (
    user_id character varying(255) NOT NULL,
    permission_id character varying(255) NOT NULL
);


--
-- Name: user_project_accesses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_project_accesses (
    id text NOT NULL,
    user_id text NOT NULL,
    project_id text NOT NULL,
    last_access timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    deleted_at timestamp with time zone
);


--
-- Name: user_project_questionnaire_sets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_project_questionnaire_sets (
    id text DEFAULT gen_random_uuid() NOT NULL,
    project_id character varying(255) NOT NULL,
    organization_id character varying(255) NOT NULL,
    questionnaire_set_id integer NOT NULL,
    user_id character varying(255) NOT NULL,
    status character varying(50) DEFAULT 'NOT_STARTED'::character varying NOT NULL,
    submitted_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: user_project_rfi_report_templates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_project_rfi_report_templates (
    id text DEFAULT gen_random_uuid() NOT NULL,
    project_id character varying(255) NOT NULL,
    organization_id character varying(255) NOT NULL,
    template_id character varying(255) NOT NULL,
    user_id character varying(255) NOT NULL,
    status character varying(50) DEFAULT 'NOT_STARTED'::character varying NOT NULL,
    submitted_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: user_project_roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_project_roles (
    user_id character varying(255) NOT NULL,
    project_id character varying(255) NOT NULL,
    role character varying(255) DEFAULT 'MANAGER'::public.user_project_role NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    last_accessed_at timestamp without time zone
);


--
-- Name: user_roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_roles (
    user_id character varying(255) NOT NULL,
    role_id character varying(255) NOT NULL
);


--
-- Name: vendors; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.vendors (
    id integer NOT NULL,
    user_id text NOT NULL,
    abn text NOT NULL,
    address text,
    category text,
    risk_level text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    is_supplier boolean DEFAULT false NOT NULL,
    contact_person text,
    goods_and_services text,
    organization_id text
);


--
-- Name: vendors_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.vendors_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: vendors_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.vendors_id_seq OWNED BY public.vendors.id;


--
-- Name: document_set_documents id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_set_documents ALTER COLUMN id SET DEFAULT nextval('public.document_set_documents_id_seq'::regclass);


--
-- Name: document_set_versions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_set_versions ALTER COLUMN id SET DEFAULT nextval('public.document_set_versions_id_seq'::regclass);


--
-- Name: document_sets id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_sets ALTER COLUMN id SET DEFAULT nextval('public.document_sets_id_seq'::regclass);


--
-- Name: logs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.logs ALTER COLUMN id SET DEFAULT nextval('public.logs_id_seq'::regclass);


--
-- Name: project_applicable_laws id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_applicable_laws ALTER COLUMN id SET DEFAULT nextval('public.project_applicable_laws_id_seq'::regclass);


--
-- Name: questionnaire_set_questionnaires id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.questionnaire_set_questionnaires ALTER COLUMN id SET DEFAULT nextval('public.questionnaire_set_questions_id_seq'::regclass);


--
-- Name: questionnaire_set_versions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.questionnaire_set_versions ALTER COLUMN id SET DEFAULT nextval('public.questionnaire_set_versions_id_seq'::regclass);


--
-- Name: questionnaire_sets id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.questionnaire_sets ALTER COLUMN id SET DEFAULT nextval('public.questionnaire_sets_id_seq'::regclass);


--
-- Name: supplier_certificates id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_certificates ALTER COLUMN id SET DEFAULT nextval('public.supplier_certificates_id_seq'::regclass);


--
-- Name: supplier_relationships id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_relationships ALTER COLUMN id SET DEFAULT nextval('public.supplier_relationships_id_seq'::regclass);


--
-- Name: suppliers id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suppliers ALTER COLUMN id SET DEFAULT nextval('public.suppliers_id_seq'::regclass);


--
-- Name: tasks id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks ALTER COLUMN id SET DEFAULT nextval('public.tasks_id_seq'::regclass);


--
-- Name: vendors id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vendors ALTER COLUMN id SET DEFAULT nextval('public.vendors_id_seq'::regclass);


--
-- Name: access_control_log_entries access_control_log_entries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.access_control_log_entries
    ADD CONSTRAINT access_control_log_entries_pkey PRIMARY KEY (id);


--
-- Name: ai_assistant_chat_messages ai_assistant_chat_messages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_assistant_chat_messages
    ADD CONSTRAINT ai_assistant_chat_messages_pkey PRIMARY KEY (id);


--
-- Name: ai_assistant_chats ai_assistant_chats_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_assistant_chats
    ADD CONSTRAINT ai_assistant_chats_pkey PRIMARY KEY (id);


--
-- Name: collection_items collection_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.collection_items
    ADD CONSTRAINT collection_items_pkey PRIMARY KEY (collection_id, question_id);


--
-- Name: contact_messages contact_messages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contact_messages
    ADD CONSTRAINT contact_messages_pkey PRIMARY KEY (id);


--
-- Name: data_room_activity_entries data_room_activity_entries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_room_activity_entries
    ADD CONSTRAINT data_room_activity_entries_pkey PRIMARY KEY (id);


--
-- Name: data_room_directories data_room_directories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_room_directories
    ADD CONSTRAINT data_room_directories_pkey PRIMARY KEY (id);


--
-- Name: data_room_index_files data_room_index_files_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_room_index_files
    ADD CONSTRAINT data_room_index_files_pkey PRIMARY KEY (id);


--
-- Name: data_room_item_permissions_effective data_room_item_permissions_effective_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_room_item_permissions_effective
    ADD CONSTRAINT data_room_item_permissions_effective_pkey PRIMARY KEY (id);


--
-- Name: data_room_item_permissions data_room_item_permissions_item_id_user_id_project_id_organ_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_room_item_permissions
    ADD CONSTRAINT data_room_item_permissions_item_id_user_id_project_id_organ_key UNIQUE (item_id, user_id, project_id, organization_id, deleted_at) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: data_room_item_permissions data_room_item_permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_room_item_permissions
    ADD CONSTRAINT data_room_item_permissions_pkey PRIMARY KEY (id);


--
-- Name: document_set_documents document_set_documents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_set_documents
    ADD CONSTRAINT document_set_documents_pkey PRIMARY KEY (id);


--
-- Name: document_set_owners document_set_owners_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_set_owners
    ADD CONSTRAINT document_set_owners_pkey PRIMARY KEY (document_set_id, user_id);


--
-- Name: document_set_versions document_set_versions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_set_versions
    ADD CONSTRAINT document_set_versions_pkey PRIMARY KEY (id);


--
-- Name: document_sets document_sets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_sets
    ADD CONSTRAINT document_sets_pkey PRIMARY KEY (id);


--
-- Name: document_types document_types_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_types
    ADD CONSTRAINT document_types_pkey PRIMARY KEY (id);


--
-- Name: document_upload_progress document_upload_progress_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_upload_progress
    ADD CONSTRAINT document_upload_progress_pkey PRIMARY KEY (id);


--
-- Name: documents documents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documents
    ADD CONSTRAINT documents_pkey PRIMARY KEY (id);


--
-- Name: email_jobs email_jobs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_jobs
    ADD CONSTRAINT email_jobs_pkey PRIMARY KEY (id);


--
-- Name: entities entities_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.entities
    ADD CONSTRAINT entities_pkey PRIMARY KEY (id);


--
-- Name: form_values form_values_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_values
    ADD CONSTRAINT form_values_pkey PRIMARY KEY (id);


--
-- Name: group_roles group_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.group_roles
    ADD CONSTRAINT group_roles_pkey PRIMARY KEY (group_id, role_id);


--
-- Name: groups groups_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.groups
    ADD CONSTRAINT groups_pkey PRIMARY KEY (id);


--
-- Name: key_issue_document_types key_issue_document_types_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.key_issue_document_types
    ADD CONSTRAINT key_issue_document_types_pkey PRIMARY KEY (key_issue_id, document_type_id);


--
-- Name: key_issues key_issues_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.key_issues
    ADD CONSTRAINT key_issues_pkey PRIMARY KEY (id);


--
-- Name: logs logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.logs
    ADD CONSTRAINT logs_pkey PRIMARY KEY (id);


--
-- Name: organizations organizations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organizations
    ADD CONSTRAINT organizations_pkey PRIMARY KEY (id);


--
-- Name: permission_roles permission_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permission_roles
    ADD CONSTRAINT permission_roles_pkey PRIMARY KEY (permission_id, role_id);


--
-- Name: permissions permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permissions
    ADD CONSTRAINT permissions_pkey PRIMARY KEY (id);


--
-- Name: project_alerts project_alerts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_alerts
    ADD CONSTRAINT project_alerts_pkey PRIMARY KEY (id);


--
-- Name: project_applicable_laws project_applicable_laws_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_applicable_laws
    ADD CONSTRAINT project_applicable_laws_pkey PRIMARY KEY (id);


--
-- Name: project_document_sets project_document_sets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_document_sets
    ADD CONSTRAINT project_document_sets_pkey PRIMARY KEY (project_id, document_set_id);


--
-- Name: project_key_issue_comments project_key_issue_comments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_key_issue_comments
    ADD CONSTRAINT project_key_issue_comments_pkey PRIMARY KEY (id);


--
-- Name: project_key_issue_documents project_key_issue_documents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_key_issue_documents
    ADD CONSTRAINT project_key_issue_documents_pkey PRIMARY KEY (id);


--
-- Name: project_key_issues project_key_issues_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_key_issues
    ADD CONSTRAINT project_key_issues_pkey PRIMARY KEY (id);


--
-- Name: project_questionnaire_sets project_questionnaire_sets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_questionnaire_sets
    ADD CONSTRAINT project_questionnaire_sets_pkey PRIMARY KEY (project_id, questionnaire_set_id);


--
-- Name: project_rfi_report_template project_rfi_report_template_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_rfi_report_template
    ADD CONSTRAINT project_rfi_report_template_pkey PRIMARY KEY (project_id, template_id);


--
-- Name: project_roles project_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_roles
    ADD CONSTRAINT project_roles_pkey PRIMARY KEY (id);


--
-- Name: project_templates project_templates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_templates
    ADD CONSTRAINT project_templates_pkey PRIMARY KEY (project_id, template_id);


--
-- Name: projects projects_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_pkey PRIMARY KEY (id);


--
-- Name: question_choices question_choices_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.question_choices
    ADD CONSTRAINT question_choices_pkey PRIMARY KEY (id);


--
-- Name: questionnaire_set_owners questionnaire_set_owners_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.questionnaire_set_owners
    ADD CONSTRAINT questionnaire_set_owners_pkey PRIMARY KEY (questionnaire_set_id, user_id);


--
-- Name: questionnaire_set_questionnaires questionnaire_set_questions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.questionnaire_set_questionnaires
    ADD CONSTRAINT questionnaire_set_questions_pkey PRIMARY KEY (id);


--
-- Name: questionnaire_set_versions questionnaire_set_versions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.questionnaire_set_versions
    ADD CONSTRAINT questionnaire_set_versions_pkey PRIMARY KEY (id);


--
-- Name: questionnaire_sets questionnaire_sets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.questionnaire_sets
    ADD CONSTRAINT questionnaire_sets_pkey PRIMARY KEY (id);


--
-- Name: questions questions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.questions
    ADD CONSTRAINT questions_pkey PRIMARY KEY (id);


--
-- Name: report_chapters report_chapters_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report_chapters
    ADD CONSTRAINT report_chapters_pkey PRIMARY KEY (id);


--
-- Name: report_comments report_comments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report_comments
    ADD CONSTRAINT report_comments_pkey PRIMARY KEY (id);


--
-- Name: resource_type_actions resource_type_actions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_type_actions
    ADD CONSTRAINT resource_type_actions_pkey PRIMARY KEY (id);


--
-- Name: resource_type_actions resource_type_actions_resource_type_id_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_type_actions
    ADD CONSTRAINT resource_type_actions_resource_type_id_name_key UNIQUE (resource_type_id, name);


--
-- Name: resource_type_group_resource_types resource_type_group_resource_types_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_type_group_resource_types
    ADD CONSTRAINT resource_type_group_resource_types_pkey PRIMARY KEY (resource_type_group_id, resource_type_id);


--
-- Name: resource_type_groups resource_type_groups_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_type_groups
    ADD CONSTRAINT resource_type_groups_pkey PRIMARY KEY (id);


--
-- Name: resource_types resource_types_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_types
    ADD CONSTRAINT resource_types_pkey PRIMARY KEY (id);


--
-- Name: rfi_assigned_users rfi_assigned_users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rfi_assigned_users
    ADD CONSTRAINT rfi_assigned_users_pkey PRIMARY KEY (rfi_id, user_id);


--
-- Name: rfi_auto_answer_job_status rfi_auto_answer_job_status_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rfi_auto_answer_job_status
    ADD CONSTRAINT rfi_auto_answer_job_status_pkey PRIMARY KEY (id);


--
-- Name: rfi_index_files rfi_index_files_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rfi_index_files
    ADD CONSTRAINT rfi_index_files_pkey PRIMARY KEY (id);


--
-- Name: rfi_related_documents rfi_related_documents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rfi_related_documents
    ADD CONSTRAINT rfi_related_documents_pkey PRIMARY KEY (id);


--
-- Name: rfi_response_citations rfi_response_citations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rfi_response_citations
    ADD CONSTRAINT rfi_response_citations_pkey PRIMARY KEY (id);


--
-- Name: rfi_responses rfi_responses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rfi_responses
    ADD CONSTRAINT rfi_responses_pkey PRIMARY KEY (id);


--
-- Name: rfis rfis_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rfis
    ADD CONSTRAINT rfis_pkey PRIMARY KEY (id);


--
-- Name: roles roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_pkey PRIMARY KEY (id);


--
-- Name: sessions sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_pkey PRIMARY KEY (id);


--
-- Name: supplier_certificates supplier_certificates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_certificates
    ADD CONSTRAINT supplier_certificates_pkey PRIMARY KEY (id);


--
-- Name: supplier_certificates supplier_certificates_supplier_id_certificate_type_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_certificates
    ADD CONSTRAINT supplier_certificates_supplier_id_certificate_type_key UNIQUE (supplier_id, certificate_type);


--
-- Name: supplier_relationships supplier_relationships_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_relationships
    ADD CONSTRAINT supplier_relationships_pkey PRIMARY KEY (id);


--
-- Name: suppliers suppliers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suppliers
    ADD CONSTRAINT suppliers_pkey PRIMARY KEY (id);


--
-- Name: task_assignees task_assignees_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_assignees
    ADD CONSTRAINT task_assignees_pkey PRIMARY KEY (task_id, user_id);


--
-- Name: task_documents task_documents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_documents
    ADD CONSTRAINT task_documents_pkey PRIMARY KEY (task_id, document_id);


--
-- Name: task_key_issues task_key_issues_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_key_issues
    ADD CONSTRAINT task_key_issues_pkey PRIMARY KEY (task_id, project_key_issue_id);


--
-- Name: tasks tasks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_pkey PRIMARY KEY (id);


--
-- Name: template_document_types template_document_types_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.template_document_types
    ADD CONSTRAINT template_document_types_pkey PRIMARY KEY (id);


--
-- Name: template_report_chapters template_report_chapters_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.template_report_chapters
    ADD CONSTRAINT template_report_chapters_pkey PRIMARY KEY (template_id, report_chapter_id);


--
-- Name: templates templates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.templates
    ADD CONSTRAINT templates_pkey PRIMARY KEY (id);


--
-- Name: todo_task_comments todo_task_comments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.todo_task_comments
    ADD CONSTRAINT todo_task_comments_pkey PRIMARY KEY (id);


--
-- Name: todo_tasks todo_tasks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.todo_tasks
    ADD CONSTRAINT todo_tasks_pkey PRIMARY KEY (id);


--
-- Name: transaction_type_templates transaction_type_templates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transaction_type_templates
    ADD CONSTRAINT transaction_type_templates_pkey PRIMARY KEY (id);


--
-- Name: user_project_accesses uk_user_project_accesses_user_project; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_project_accesses
    ADD CONSTRAINT uk_user_project_accesses_user_project UNIQUE (user_id, project_id);


--
-- Name: user_project_questionnaire_sets uk_user_project_questionnaire_sets; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_project_questionnaire_sets
    ADD CONSTRAINT uk_user_project_questionnaire_sets UNIQUE (project_id, organization_id, questionnaire_set_id, user_id);


--
-- Name: user_project_rfi_report_templates uk_user_project_rfi_report_templates; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_project_rfi_report_templates
    ADD CONSTRAINT uk_user_project_rfi_report_templates UNIQUE (project_id, organization_id, template_id, user_id);


--
-- Name: data_room_item_permissions_effective unique_effective_permission; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_room_item_permissions_effective
    ADD CONSTRAINT unique_effective_permission UNIQUE (item_id, user_id, project_id, permission_source);


--
-- Name: documents unique_name_in_directory; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documents
    ADD CONSTRAINT unique_name_in_directory UNIQUE (directory_id, name, deleted_at);


--
-- Name: data_room_directories unique_name_in_parent; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_room_directories
    ADD CONSTRAINT unique_name_in_parent UNIQUE (parent_id, name, deleted_at);


--
-- Name: user_document_assignments user_document_assignments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_document_assignments
    ADD CONSTRAINT user_document_assignments_pkey PRIMARY KEY (user_id, document_id);


--
-- Name: user_groups user_groups_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_groups
    ADD CONSTRAINT user_groups_pkey PRIMARY KEY (user_id, group_id);


--
-- Name: user_notification_settings user_notification_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_notification_settings
    ADD CONSTRAINT user_notification_settings_pkey PRIMARY KEY (id);


--
-- Name: user_organization_roles user_organization_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_organization_roles
    ADD CONSTRAINT user_organization_roles_pkey PRIMARY KEY (user_id, organization_id);


--
-- Name: user_permissions user_permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_permissions
    ADD CONSTRAINT user_permissions_pkey PRIMARY KEY (user_id, permission_id);


--
-- Name: user_project_accesses user_project_accesses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_project_accesses
    ADD CONSTRAINT user_project_accesses_pkey PRIMARY KEY (id);


--
-- Name: user_project_questionnaire_sets user_project_questionnaire_sets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_project_questionnaire_sets
    ADD CONSTRAINT user_project_questionnaire_sets_pkey PRIMARY KEY (id);


--
-- Name: user_project_rfi_report_templates user_project_rfi_report_templates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_project_rfi_report_templates
    ADD CONSTRAINT user_project_rfi_report_templates_pkey PRIMARY KEY (id);


--
-- Name: user_project_roles user_project_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_project_roles
    ADD CONSTRAINT user_project_roles_pkey PRIMARY KEY (user_id, project_id);


--
-- Name: user_roles user_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_pkey PRIMARY KEY (user_id, role_id);


--
-- Name: users users_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_key UNIQUE (email);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: vendors vendors_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vendors
    ADD CONSTRAINT vendors_pkey PRIMARY KEY (id);


--
-- Name: idx_ai_assistant_chat_messages_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ai_assistant_chat_messages_deleted_at ON public.ai_assistant_chat_messages USING btree (deleted_at);


--
-- Name: idx_ai_assistant_chats_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ai_assistant_chats_deleted_at ON public.ai_assistant_chats USING btree (deleted_at);


--
-- Name: idx_collection_items_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_collection_items_deleted_at ON public.collection_items USING btree (deleted_at);


--
-- Name: idx_contact_messages_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_contact_messages_deleted_at ON public.contact_messages USING btree (deleted_at);


--
-- Name: idx_data_room_directories_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_data_room_directories_deleted_at ON public.data_room_directories USING btree (deleted_at);


--
-- Name: idx_data_room_index_files_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_data_room_index_files_deleted_at ON public.data_room_index_files USING btree (deleted_at);


--
-- Name: idx_data_room_item_permissions_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_data_room_item_permissions_deleted_at ON public.data_room_item_permissions USING btree (deleted_at);


--
-- Name: idx_data_room_item_permissions_item_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_data_room_item_permissions_item_id ON public.data_room_item_permissions USING btree (item_id);


--
-- Name: idx_data_room_item_permissions_organization_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_data_room_item_permissions_organization_id ON public.data_room_item_permissions USING btree (organization_id);


--
-- Name: idx_data_room_item_permissions_project_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_data_room_item_permissions_project_id ON public.data_room_item_permissions USING btree (project_id);


--
-- Name: idx_data_room_item_permissions_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_data_room_item_permissions_user_id ON public.data_room_item_permissions USING btree (user_id);


--
-- Name: idx_data_room_item_permissions_user_project_deleted; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_data_room_item_permissions_user_project_deleted ON public.data_room_item_permissions USING btree (user_id, project_id, deleted_at) WHERE (deleted_at IS NULL);


--
-- Name: idx_data_room_item_permissions_user_project_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_data_room_item_permissions_user_project_type ON public.data_room_item_permissions USING btree (user_id, project_id, item_type) WHERE (deleted_at IS NULL);


--
-- Name: idx_directories_creator_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_directories_creator_id ON public.data_room_directories USING btree (creator_id) WHERE (deleted_at IS NULL);


--
-- Name: idx_directories_id_path; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_directories_id_path ON public.data_room_directories USING btree (id_path) WHERE (deleted_at IS NULL);


--
-- Name: idx_directories_id_path_pattern; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_directories_id_path_pattern ON public.data_room_directories USING btree (id_path varchar_pattern_ops) WHERE (deleted_at IS NULL);


--
-- Name: idx_directories_name_text_pattern; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_directories_name_text_pattern ON public.data_room_directories USING btree (name text_pattern_ops) WHERE (deleted_at IS NULL);


--
-- Name: idx_directories_parent_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_directories_parent_id ON public.data_room_directories USING btree (parent_id) WHERE (deleted_at IS NULL);


--
-- Name: idx_directories_project_deleted; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_directories_project_deleted ON public.data_room_directories USING btree (project_id) WHERE (deleted_at IS NULL);


--
-- Name: idx_directories_project_parent; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_directories_project_parent ON public.data_room_directories USING btree (project_id, parent_id) WHERE (deleted_at IS NULL);


--
-- Name: idx_document_set_owners_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_document_set_owners_deleted_at ON public.document_set_owners USING btree (deleted_at);


--
-- Name: idx_document_types_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_document_types_deleted_at ON public.document_types USING btree (deleted_at);


--
-- Name: idx_document_types_name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_document_types_name ON public.document_types USING btree (name);


--
-- Name: idx_document_upload_progress_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_document_upload_progress_deleted_at ON public.report_comments USING btree (deleted_at);


--
-- Name: idx_documents_creator_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_documents_creator_id ON public.documents USING btree (creator_id) WHERE (deleted_at IS NULL);


--
-- Name: idx_documents_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_documents_deleted_at ON public.documents USING btree (deleted_at);


--
-- Name: idx_documents_directory_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_documents_directory_id ON public.documents USING btree (directory_id) WHERE (deleted_at IS NULL);


--
-- Name: idx_documents_id_path_pattern; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_documents_id_path_pattern ON public.documents USING btree (id_path varchar_pattern_ops) WHERE (deleted_at IS NULL);


--
-- Name: idx_documents_name_text_pattern; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_documents_name_text_pattern ON public.documents USING btree (name text_pattern_ops) WHERE (deleted_at IS NULL);


--
-- Name: idx_documents_project_deleted; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_documents_project_deleted ON public.documents USING btree (project_id) WHERE (deleted_at IS NULL);


--
-- Name: idx_documents_project_directory; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_documents_project_directory ON public.documents USING btree (project_id, directory_id) WHERE (deleted_at IS NULL);


--
-- Name: idx_documents_source_document_set; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_documents_source_document_set ON public.documents USING btree (source_document_set_id, source_document_set_document_id);


--
-- Name: idx_effective_perms_item; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_effective_perms_item ON public.data_room_item_permissions_effective USING btree (item_id);


--
-- Name: idx_effective_perms_user_project; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_effective_perms_user_project ON public.data_room_item_permissions_effective USING btree (user_id, project_id, item_id);


--
-- Name: idx_email_jobs_scheduled; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_email_jobs_scheduled ON public.email_jobs USING btree (scheduled_at) WHERE ((status)::text = 'pending'::text);


--
-- Name: idx_email_jobs_status_priority; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_email_jobs_status_priority ON public.email_jobs USING btree (status, priority, scheduled_at);


--
-- Name: idx_entities_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_entities_deleted_at ON public.entities USING btree (deleted_at);


--
-- Name: idx_form_values_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_form_values_deleted_at ON public.form_values USING btree (deleted_at);


--
-- Name: idx_key_issue_document_types_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_key_issue_document_types_deleted_at ON public.key_issue_document_types USING btree (deleted_at);


--
-- Name: idx_key_issues_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_key_issues_deleted_at ON public.key_issues USING btree (deleted_at);


--
-- Name: idx_logs_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_logs_created_at ON public.logs USING btree (created_at);


--
-- Name: idx_logs_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_logs_deleted_at ON public.logs USING btree (deleted_at);


--
-- Name: idx_logs_level; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_logs_level ON public.logs USING btree (level);


--
-- Name: idx_logs_source; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_logs_source ON public.logs USING btree (source);


--
-- Name: idx_organizations_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_organizations_deleted_at ON public.organizations USING btree (deleted_at);


--
-- Name: idx_organizations_slug; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_organizations_slug ON public.organizations USING btree (slug);


--
-- Name: idx_project_document_sets_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_project_document_sets_deleted_at ON public.project_document_sets USING btree (deleted_at);


--
-- Name: idx_project_key_issue_comments_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_project_key_issue_comments_deleted_at ON public.project_key_issue_comments USING btree (deleted_at);


--
-- Name: idx_project_key_issue_documents_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_project_key_issue_documents_deleted_at ON public.project_key_issue_documents USING btree (deleted_at);


--
-- Name: idx_project_key_issue_documents_document_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_project_key_issue_documents_document_id ON public.project_key_issue_documents USING btree (document_id);


--
-- Name: idx_project_key_issue_documents_project_key_issue_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_project_key_issue_documents_project_key_issue_id ON public.project_key_issue_documents USING btree (project_key_issue_id);


--
-- Name: idx_project_key_issues_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_project_key_issues_deleted_at ON public.project_key_issues USING btree (deleted_at);


--
-- Name: idx_project_key_issues_key_issue_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_project_key_issues_key_issue_id ON public.project_key_issues USING btree (key_issue_id);


--
-- Name: idx_project_key_issues_project_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_project_key_issues_project_id ON public.project_key_issues USING btree (project_id);


--
-- Name: idx_project_questionnaire_sets_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_project_questionnaire_sets_deleted_at ON public.project_questionnaire_sets USING btree (deleted_at);


--
-- Name: idx_project_rfi_report_template_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_project_rfi_report_template_deleted_at ON public.project_rfi_report_template USING btree (deleted_at);


--
-- Name: idx_project_roles_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_project_roles_deleted_at ON public.project_roles USING btree (deleted_at);


--
-- Name: idx_project_templates_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_project_templates_deleted_at ON public.project_templates USING btree (deleted_at);


--
-- Name: idx_projects_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_projects_deleted_at ON public.projects USING btree (deleted_at);


--
-- Name: idx_question_choices_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_question_choices_deleted_at ON public.question_choices USING btree (deleted_at);


--
-- Name: idx_questionnaire_set_owners_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_questionnaire_set_owners_deleted_at ON public.questionnaire_set_owners USING btree (deleted_at);


--
-- Name: idx_questions_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_questions_deleted_at ON public.questions USING btree (deleted_at);


--
-- Name: idx_report_chapters_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_report_chapters_deleted_at ON public.report_chapters USING btree (deleted_at);


--
-- Name: idx_report_comments_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_report_comments_deleted_at ON public.report_comments USING btree (deleted_at);


--
-- Name: idx_rfi_index_files_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_rfi_index_files_deleted_at ON public.rfi_index_files USING btree (deleted_at);


--
-- Name: idx_rfis_questionnaire_set; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_rfis_questionnaire_set ON public.rfis USING btree (source_questionnaire_set_id, source_questionnaire_set_questionnaire_id);


--
-- Name: idx_sessions_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_sessions_deleted_at ON public.sessions USING btree (deleted_at);


--
-- Name: idx_template_document_types_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_template_document_types_deleted_at ON public.template_document_types USING btree (deleted_at);


--
-- Name: idx_templates_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_templates_deleted_at ON public.templates USING btree (deleted_at);


--
-- Name: idx_todo_task_comments_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_todo_task_comments_deleted_at ON public.todo_task_comments USING btree (deleted_at);


--
-- Name: idx_todo_tasks_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_todo_tasks_deleted_at ON public.todo_tasks USING btree (deleted_at);


--
-- Name: idx_transaction_type_templates_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_transaction_type_templates_deleted_at ON public.transaction_type_templates USING btree (deleted_at);


--
-- Name: idx_user_doc_assignments_composite; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_doc_assignments_composite ON public.user_document_assignments USING btree (user_id, document_id) WHERE (deleted_at IS NULL);


--
-- Name: idx_user_doc_assignments_doc_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_doc_assignments_doc_id ON public.user_document_assignments USING btree (document_id) WHERE (deleted_at IS NULL);


--
-- Name: idx_user_document_assignments_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_document_assignments_deleted_at ON public.user_document_assignments USING btree (deleted_at);


--
-- Name: idx_user_document_assignments_user_project; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_document_assignments_user_project ON public.user_document_assignments USING btree (user_id, project_id) WHERE (deleted_at IS NULL);


--
-- Name: idx_user_organization_roles_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_organization_roles_deleted_at ON public.user_organization_roles USING btree (deleted_at);


--
-- Name: idx_user_project_accesses_last_access; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_project_accesses_last_access ON public.user_project_accesses USING btree (last_access);


--
-- Name: idx_user_project_accesses_project_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_project_accesses_project_id ON public.user_project_accesses USING btree (project_id);


--
-- Name: idx_user_project_accesses_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_project_accesses_user_id ON public.user_project_accesses USING btree (user_id);


--
-- Name: idx_user_project_questionnaire_sets_composite; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_project_questionnaire_sets_composite ON public.user_project_questionnaire_sets USING btree (project_id, organization_id, questionnaire_set_id, user_id);


--
-- Name: idx_user_project_questionnaire_sets_organization_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_project_questionnaire_sets_organization_id ON public.user_project_questionnaire_sets USING btree (organization_id);


--
-- Name: idx_user_project_questionnaire_sets_project_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_project_questionnaire_sets_project_id ON public.user_project_questionnaire_sets USING btree (project_id);


--
-- Name: idx_user_project_questionnaire_sets_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_project_questionnaire_sets_status ON public.user_project_questionnaire_sets USING btree (status);


--
-- Name: idx_user_project_questionnaire_sets_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_project_questionnaire_sets_user_id ON public.user_project_questionnaire_sets USING btree (user_id);


--
-- Name: idx_user_project_rfi_report_templates_composite; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_project_rfi_report_templates_composite ON public.user_project_rfi_report_templates USING btree (project_id, organization_id, template_id, user_id);


--
-- Name: idx_user_project_rfi_report_templates_organization_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_project_rfi_report_templates_organization_id ON public.user_project_rfi_report_templates USING btree (organization_id);


--
-- Name: idx_user_project_rfi_report_templates_project_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_project_rfi_report_templates_project_id ON public.user_project_rfi_report_templates USING btree (project_id);


--
-- Name: idx_user_project_rfi_report_templates_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_project_rfi_report_templates_status ON public.user_project_rfi_report_templates USING btree (status);


--
-- Name: idx_user_project_rfi_report_templates_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_project_rfi_report_templates_user_id ON public.user_project_rfi_report_templates USING btree (user_id);


--
-- Name: idx_user_project_roles_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_project_roles_deleted_at ON public.user_project_roles USING btree (deleted_at);


--
-- Name: idx_users_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_users_deleted_at ON public.users USING btree (deleted_at);


--
-- Name: access_control_log_entries access_control_log_entries_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.access_control_log_entries
    ADD CONSTRAINT access_control_log_entries_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: ai_assistant_chat_messages ai_assistant_chat_messages_chat_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_assistant_chat_messages
    ADD CONSTRAINT ai_assistant_chat_messages_chat_id_fkey FOREIGN KEY (chat_id) REFERENCES public.ai_assistant_chats(id);


--
-- Name: document_set_documents document_set_documents_creator_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_set_documents
    ADD CONSTRAINT document_set_documents_creator_id_fkey FOREIGN KEY (creator_id) REFERENCES public.users(id);


--
-- Name: document_set_documents document_set_documents_document_set_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_set_documents
    ADD CONSTRAINT document_set_documents_document_set_id_fkey FOREIGN KEY (document_set_id) REFERENCES public.document_sets(id);


--
-- Name: document_set_documents document_set_documents_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_set_documents
    ADD CONSTRAINT document_set_documents_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id);


--
-- Name: document_set_owners document_set_owners_document_set_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_set_owners
    ADD CONSTRAINT document_set_owners_document_set_id_fkey FOREIGN KEY (document_set_id) REFERENCES public.document_sets(id);


--
-- Name: document_set_owners document_set_owners_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_set_owners
    ADD CONSTRAINT document_set_owners_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: document_set_versions document_set_versions_creator_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_set_versions
    ADD CONSTRAINT document_set_versions_creator_id_fkey FOREIGN KEY (creator_id) REFERENCES public.users(id);


--
-- Name: document_set_versions document_set_versions_document_set_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_set_versions
    ADD CONSTRAINT document_set_versions_document_set_id_fkey FOREIGN KEY (document_set_id) REFERENCES public.document_sets(id);


--
-- Name: document_set_versions document_set_versions_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_set_versions
    ADD CONSTRAINT document_set_versions_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id);


--
-- Name: document_sets document_sets_creator_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_sets
    ADD CONSTRAINT document_sets_creator_id_fkey FOREIGN KEY (creator_id) REFERENCES public.users(id);


--
-- Name: document_sets document_sets_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_sets
    ADD CONSTRAINT document_sets_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id);


--
-- Name: ai_assistant_chat_messages fk_ai_assistant_chat_messages_ai_assistant_chats; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_assistant_chat_messages
    ADD CONSTRAINT fk_ai_assistant_chat_messages_ai_assistant_chats FOREIGN KEY (chat_id) REFERENCES public.ai_assistant_chats(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: ai_assistant_chats fk_ai_assistant_chats_documents; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_assistant_chats
    ADD CONSTRAINT fk_ai_assistant_chats_documents FOREIGN KEY (document_id) REFERENCES public.documents(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: ai_assistant_chats fk_ai_assistant_chats_organizations; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_assistant_chats
    ADD CONSTRAINT fk_ai_assistant_chats_organizations FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: ai_assistant_chats fk_ai_assistant_chats_projects; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_assistant_chats
    ADD CONSTRAINT fk_ai_assistant_chats_projects FOREIGN KEY (project_id) REFERENCES public.projects(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: collection_items fk_collection_items_collection; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.collection_items
    ADD CONSTRAINT fk_collection_items_collection FOREIGN KEY (collection_id) REFERENCES public.questions(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: collection_items fk_collection_items_question; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.collection_items
    ADD CONSTRAINT fk_collection_items_question FOREIGN KEY (question_id) REFERENCES public.questions(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: data_room_directories fk_data_room_directories_creator; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_room_directories
    ADD CONSTRAINT fk_data_room_directories_creator FOREIGN KEY (creator_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: data_room_directories fk_data_room_directories_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_room_directories
    ADD CONSTRAINT fk_data_room_directories_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: data_room_directories fk_data_room_directories_parent; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_room_directories
    ADD CONSTRAINT fk_data_room_directories_parent FOREIGN KEY (parent_id) REFERENCES public.data_room_directories(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: data_room_directories fk_data_room_directories_project; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_room_directories
    ADD CONSTRAINT fk_data_room_directories_project FOREIGN KEY (project_id) REFERENCES public.projects(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: data_room_index_files fk_data_room_index_files_organizations; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_room_index_files
    ADD CONSTRAINT fk_data_room_index_files_organizations FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: data_room_index_files fk_data_room_index_files_projects; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_room_index_files
    ADD CONSTRAINT fk_data_room_index_files_projects FOREIGN KEY (project_id) REFERENCES public.projects(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: data_room_index_files fk_data_room_index_files_users; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_room_index_files
    ADD CONSTRAINT fk_data_room_index_files_users FOREIGN KEY (uploaded_by) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: data_room_item_permissions fk_data_room_item_permissions_granted_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_room_item_permissions
    ADD CONSTRAINT fk_data_room_item_permissions_granted_by FOREIGN KEY (granted_by) REFERENCES public.users(id);


--
-- Name: data_room_item_permissions fk_data_room_item_permissions_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_room_item_permissions
    ADD CONSTRAINT fk_data_room_item_permissions_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id);


--
-- Name: data_room_item_permissions fk_data_room_item_permissions_project; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_room_item_permissions
    ADD CONSTRAINT fk_data_room_item_permissions_project FOREIGN KEY (project_id) REFERENCES public.projects(id);


--
-- Name: data_room_item_permissions fk_data_room_item_permissions_user; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_room_item_permissions
    ADD CONSTRAINT fk_data_room_item_permissions_user FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: document_set_documents fk_document_set_documents_version; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_set_documents
    ADD CONSTRAINT fk_document_set_documents_version FOREIGN KEY (document_set_version_id) REFERENCES public.document_set_versions(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: document_upload_progress fk_document_upload_progress_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_upload_progress
    ADD CONSTRAINT fk_document_upload_progress_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: document_upload_progress fk_document_upload_progress_project; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_upload_progress
    ADD CONSTRAINT fk_document_upload_progress_project FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;


--
-- Name: document_upload_progress fk_document_upload_progress_uploaded_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_upload_progress
    ADD CONSTRAINT fk_document_upload_progress_uploaded_by FOREIGN KEY (uploaded_by_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: documents fk_documents_creator; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documents
    ADD CONSTRAINT fk_documents_creator FOREIGN KEY (creator_id) REFERENCES public.users(id) ON UPDATE CASCADE;


--
-- Name: documents fk_documents_directory; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documents
    ADD CONSTRAINT fk_documents_directory FOREIGN KEY (directory_id) REFERENCES public.data_room_directories(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: documents fk_documents_project; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documents
    ADD CONSTRAINT fk_documents_project FOREIGN KEY (project_id) REFERENCES public.projects(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: documents fk_documents_source_document_set; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documents
    ADD CONSTRAINT fk_documents_source_document_set FOREIGN KEY (source_document_set_id) REFERENCES public.document_sets(id) ON DELETE SET NULL;


--
-- Name: entities fk_entities_creator; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.entities
    ADD CONSTRAINT fk_entities_creator FOREIGN KEY (creator_id) REFERENCES public.users(id) ON UPDATE CASCADE;


--
-- Name: entities fk_entities_project; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.entities
    ADD CONSTRAINT fk_entities_project FOREIGN KEY (project_id) REFERENCES public.projects(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: form_values fk_form_values_document; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_values
    ADD CONSTRAINT fk_form_values_document FOREIGN KEY (document_id) REFERENCES public.documents(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: form_values fk_form_values_project; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_values
    ADD CONSTRAINT fk_form_values_project FOREIGN KEY (project_id) REFERENCES public.projects(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: form_values fk_form_values_question; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_values
    ADD CONSTRAINT fk_form_values_question FOREIGN KEY (question_id) REFERENCES public.questions(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: form_values fk_form_values_template; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_values
    ADD CONSTRAINT fk_form_values_template FOREIGN KEY (template_id) REFERENCES public.templates(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: form_values fk_form_values_user; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_values
    ADD CONSTRAINT fk_form_values_user FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE;


--
-- Name: key_issue_document_types fk_key_issue_document_types_document_type; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.key_issue_document_types
    ADD CONSTRAINT fk_key_issue_document_types_document_type FOREIGN KEY (document_type_id) REFERENCES public.document_types(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: key_issue_document_types fk_key_issue_document_types_key_issue; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.key_issue_document_types
    ADD CONSTRAINT fk_key_issue_document_types_key_issue FOREIGN KEY (key_issue_id) REFERENCES public.key_issues(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: key_issues fk_key_issues_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.key_issues
    ADD CONSTRAINT fk_key_issues_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: key_issues fk_key_issues_owner; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.key_issues
    ADD CONSTRAINT fk_key_issues_owner FOREIGN KEY (owner_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: organizations fk_organizations_owner; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organizations
    ADD CONSTRAINT fk_organizations_owner FOREIGN KEY (owner_id) REFERENCES public.users(id) ON UPDATE CASCADE;


--
-- Name: project_alerts fk_project_alerts_project; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_alerts
    ADD CONSTRAINT fk_project_alerts_project FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;


--
-- Name: project_document_sets fk_project_document_sets_creator; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_document_sets
    ADD CONSTRAINT fk_project_document_sets_creator FOREIGN KEY (creator_id) REFERENCES public.users(id) ON UPDATE CASCADE;


--
-- Name: project_document_sets fk_project_document_sets_document_set; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_document_sets
    ADD CONSTRAINT fk_project_document_sets_document_set FOREIGN KEY (document_set_id) REFERENCES public.document_sets(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: project_document_sets fk_project_document_sets_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_document_sets
    ADD CONSTRAINT fk_project_document_sets_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: project_document_sets fk_project_document_sets_project; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_document_sets
    ADD CONSTRAINT fk_project_document_sets_project FOREIGN KEY (project_id) REFERENCES public.projects(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: project_key_issue_comments fk_project_key_issue_comments_project_key_issue; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_key_issue_comments
    ADD CONSTRAINT fk_project_key_issue_comments_project_key_issue FOREIGN KEY (project_key_issue_id) REFERENCES public.project_key_issues(id) ON DELETE CASCADE;


--
-- Name: project_key_issue_comments fk_project_key_issue_comments_projects; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_key_issue_comments
    ADD CONSTRAINT fk_project_key_issue_comments_projects FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;


--
-- Name: project_key_issue_comments fk_project_key_issue_comments_users; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_key_issue_comments
    ADD CONSTRAINT fk_project_key_issue_comments_users FOREIGN KEY (commenter_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: project_key_issue_documents fk_project_key_issue_documents_document; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_key_issue_documents
    ADD CONSTRAINT fk_project_key_issue_documents_document FOREIGN KEY (document_id) REFERENCES public.documents(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: project_key_issue_documents fk_project_key_issue_documents_project_key_issue; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_key_issue_documents
    ADD CONSTRAINT fk_project_key_issue_documents_project_key_issue FOREIGN KEY (project_key_issue_id) REFERENCES public.project_key_issues(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: project_key_issues fk_project_key_issues_key_issue; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_key_issues
    ADD CONSTRAINT fk_project_key_issues_key_issue FOREIGN KEY (key_issue_id) REFERENCES public.key_issues(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: project_key_issues fk_project_key_issues_owner; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_key_issues
    ADD CONSTRAINT fk_project_key_issues_owner FOREIGN KEY (owner_id) REFERENCES public.users(id) ON UPDATE CASCADE;


--
-- Name: project_key_issues fk_project_key_issues_project; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_key_issues
    ADD CONSTRAINT fk_project_key_issues_project FOREIGN KEY (project_id) REFERENCES public.projects(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: project_questionnaire_sets fk_project_questionnaire_sets_creator; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_questionnaire_sets
    ADD CONSTRAINT fk_project_questionnaire_sets_creator FOREIGN KEY (creator_id) REFERENCES public.users(id) ON UPDATE CASCADE;


--
-- Name: project_questionnaire_sets fk_project_questionnaire_sets_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_questionnaire_sets
    ADD CONSTRAINT fk_project_questionnaire_sets_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: project_questionnaire_sets fk_project_questionnaire_sets_project; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_questionnaire_sets
    ADD CONSTRAINT fk_project_questionnaire_sets_project FOREIGN KEY (project_id) REFERENCES public.projects(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: project_questionnaire_sets fk_project_questionnaire_sets_questionnaire_set; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_questionnaire_sets
    ADD CONSTRAINT fk_project_questionnaire_sets_questionnaire_set FOREIGN KEY (questionnaire_set_id) REFERENCES public.questionnaire_sets(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: project_questionnaire_sets fk_project_questionnaire_sets_version; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_questionnaire_sets
    ADD CONSTRAINT fk_project_questionnaire_sets_version FOREIGN KEY (questionnaire_set_version_id) REFERENCES public.questionnaire_set_versions(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: project_rfi_report_template fk_project_rfi_report_template_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_rfi_report_template
    ADD CONSTRAINT fk_project_rfi_report_template_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: project_rfi_report_template fk_project_rfi_report_template_project; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_rfi_report_template
    ADD CONSTRAINT fk_project_rfi_report_template_project FOREIGN KEY (project_id) REFERENCES public.projects(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: project_rfi_report_template fk_project_rfi_report_template_questionnaire_set; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_rfi_report_template
    ADD CONSTRAINT fk_project_rfi_report_template_questionnaire_set FOREIGN KEY (template_id) REFERENCES public.templates(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: project_roles fk_project_roles_project; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_roles
    ADD CONSTRAINT fk_project_roles_project FOREIGN KEY (project_id) REFERENCES public.projects(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: project_templates fk_project_templates_project; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_templates
    ADD CONSTRAINT fk_project_templates_project FOREIGN KEY (project_id) REFERENCES public.projects(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: project_templates fk_project_templates_template; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_templates
    ADD CONSTRAINT fk_project_templates_template FOREIGN KEY (template_id) REFERENCES public.templates(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: projects fk_projects_creator; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT fk_projects_creator FOREIGN KEY (creator_id) REFERENCES public.users(id) ON UPDATE CASCADE;


--
-- Name: projects fk_projects_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT fk_projects_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: questionnaire_set_questionnaires fk_questionnaire_set_questionnaires_version; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.questionnaire_set_questionnaires
    ADD CONSTRAINT fk_questionnaire_set_questionnaires_version FOREIGN KEY (questionnaire_set_version_id) REFERENCES public.questionnaire_set_versions(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: question_choices fk_questions_choices; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.question_choices
    ADD CONSTRAINT fk_questions_choices FOREIGN KEY (question_id) REFERENCES public.questions(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: questions fk_questions_creator; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.questions
    ADD CONSTRAINT fk_questions_creator FOREIGN KEY (creator_id) REFERENCES public.users(id) ON UPDATE CASCADE;


--
-- Name: questions fk_questions_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.questions
    ADD CONSTRAINT fk_questions_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: report_comments fk_report_comments_documents; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report_comments
    ADD CONSTRAINT fk_report_comments_documents FOREIGN KEY (document_id) REFERENCES public.documents(id) ON DELETE CASCADE;


--
-- Name: report_comments fk_report_comments_projects; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report_comments
    ADD CONSTRAINT fk_report_comments_projects FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;


--
-- Name: report_comments fk_report_comments_templates; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report_comments
    ADD CONSTRAINT fk_report_comments_templates FOREIGN KEY (template_id) REFERENCES public.templates(id) ON DELETE CASCADE;


--
-- Name: report_comments fk_report_comments_users; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report_comments
    ADD CONSTRAINT fk_report_comments_users FOREIGN KEY (commenter_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: rfi_auto_answer_job_status fk_rfi_auto_answer_job_status_project; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rfi_auto_answer_job_status
    ADD CONSTRAINT fk_rfi_auto_answer_job_status_project FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;


--
-- Name: rfi_index_files fk_rfi_index_files_organizations; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rfi_index_files
    ADD CONSTRAINT fk_rfi_index_files_organizations FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: rfi_index_files fk_rfi_index_files_projects; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rfi_index_files
    ADD CONSTRAINT fk_rfi_index_files_projects FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;


--
-- Name: rfi_index_files fk_rfi_index_files_users; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rfi_index_files
    ADD CONSTRAINT fk_rfi_index_files_users FOREIGN KEY (uploaded_by) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: rfi_response_citations fk_rfi_response_citations_document; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rfi_response_citations
    ADD CONSTRAINT fk_rfi_response_citations_document FOREIGN KEY (document_id) REFERENCES public.documents(id) ON DELETE CASCADE;


--
-- Name: rfi_response_citations fk_rfi_response_citations_project; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rfi_response_citations
    ADD CONSTRAINT fk_rfi_response_citations_project FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;


--
-- Name: rfi_response_citations fk_rfi_response_citations_response; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rfi_response_citations
    ADD CONSTRAINT fk_rfi_response_citations_response FOREIGN KEY (response_id) REFERENCES public.rfi_responses(id) ON DELETE CASCADE;


--
-- Name: rfis fk_rfis_questionnaire_set; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rfis
    ADD CONSTRAINT fk_rfis_questionnaire_set FOREIGN KEY (source_questionnaire_set_id) REFERENCES public.questionnaire_sets(id) ON DELETE SET NULL;


--
-- Name: rfis fk_rfis_questionnaire_set_questionnaire; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rfis
    ADD CONSTRAINT fk_rfis_questionnaire_set_questionnaire FOREIGN KEY (source_questionnaire_set_questionnaire_id) REFERENCES public.questionnaire_set_questionnaires(id) ON DELETE SET NULL;


--
-- Name: sessions fk_sessions_user; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: template_document_types fk_template_document_types_document_type; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.template_document_types
    ADD CONSTRAINT fk_template_document_types_document_type FOREIGN KEY (document_type_id) REFERENCES public.document_types(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: template_document_types fk_template_document_types_template; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.template_document_types
    ADD CONSTRAINT fk_template_document_types_template FOREIGN KEY (template_id) REFERENCES public.templates(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: template_report_chapters fk_template_report_chapters_report_chapter; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.template_report_chapters
    ADD CONSTRAINT fk_template_report_chapters_report_chapter FOREIGN KEY (report_chapter_id) REFERENCES public.report_chapters(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: template_report_chapters fk_template_report_chapters_template; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.template_report_chapters
    ADD CONSTRAINT fk_template_report_chapters_template FOREIGN KEY (template_id) REFERENCES public.templates(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: templates fk_templates_creator; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.templates
    ADD CONSTRAINT fk_templates_creator FOREIGN KEY (creator_id) REFERENCES public.users(id) ON UPDATE CASCADE;


--
-- Name: templates fk_templates_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.templates
    ADD CONSTRAINT fk_templates_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: todo_task_comments fk_todo_task_comments_task; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.todo_task_comments
    ADD CONSTRAINT fk_todo_task_comments_task FOREIGN KEY (task_id) REFERENCES public.todo_tasks(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: todo_task_comments fk_todo_task_comments_user; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.todo_task_comments
    ADD CONSTRAINT fk_todo_task_comments_user FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE;


--
-- Name: todo_tasks fk_todo_tasks_creator; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.todo_tasks
    ADD CONSTRAINT fk_todo_tasks_creator FOREIGN KEY (creator_id) REFERENCES public.users(id) ON UPDATE CASCADE;


--
-- Name: todo_tasks fk_todo_tasks_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.todo_tasks
    ADD CONSTRAINT fk_todo_tasks_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: todo_tasks fk_todo_tasks_project; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.todo_tasks
    ADD CONSTRAINT fk_todo_tasks_project FOREIGN KEY (project_id) REFERENCES public.projects(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: transaction_type_templates fk_transaction_type_templates_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transaction_type_templates
    ADD CONSTRAINT fk_transaction_type_templates_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: transaction_type_templates fk_transaction_type_templates_template; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transaction_type_templates
    ADD CONSTRAINT fk_transaction_type_templates_template FOREIGN KEY (template_id) REFERENCES public.templates(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: user_document_assignments fk_user_document_assignments_document; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_document_assignments
    ADD CONSTRAINT fk_user_document_assignments_document FOREIGN KEY (document_id) REFERENCES public.documents(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: user_document_assignments fk_user_document_assignments_user; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_document_assignments
    ADD CONSTRAINT fk_user_document_assignments_user FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: user_notification_settings fk_user_notification_settings_user; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_notification_settings
    ADD CONSTRAINT fk_user_notification_settings_user FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: user_organization_roles fk_user_organization_roles_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_organization_roles
    ADD CONSTRAINT fk_user_organization_roles_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: user_project_accesses fk_user_project_accesses_project_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_project_accesses
    ADD CONSTRAINT fk_user_project_accesses_project_id FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;


--
-- Name: user_project_accesses fk_user_project_accesses_user_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_project_accesses
    ADD CONSTRAINT fk_user_project_accesses_user_id FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: user_project_questionnaire_sets fk_user_project_questionnaire_sets_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_project_questionnaire_sets
    ADD CONSTRAINT fk_user_project_questionnaire_sets_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: user_project_questionnaire_sets fk_user_project_questionnaire_sets_project; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_project_questionnaire_sets
    ADD CONSTRAINT fk_user_project_questionnaire_sets_project FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;


--
-- Name: user_project_questionnaire_sets fk_user_project_questionnaire_sets_questionnaire_set; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_project_questionnaire_sets
    ADD CONSTRAINT fk_user_project_questionnaire_sets_questionnaire_set FOREIGN KEY (questionnaire_set_id) REFERENCES public.questionnaire_sets(id) ON DELETE CASCADE;


--
-- Name: user_project_questionnaire_sets fk_user_project_questionnaire_sets_user; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_project_questionnaire_sets
    ADD CONSTRAINT fk_user_project_questionnaire_sets_user FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: user_project_rfi_report_templates fk_user_project_rfi_report_templates_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_project_rfi_report_templates
    ADD CONSTRAINT fk_user_project_rfi_report_templates_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: user_project_rfi_report_templates fk_user_project_rfi_report_templates_project; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_project_rfi_report_templates
    ADD CONSTRAINT fk_user_project_rfi_report_templates_project FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;


--
-- Name: user_project_rfi_report_templates fk_user_project_rfi_report_templates_template; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_project_rfi_report_templates
    ADD CONSTRAINT fk_user_project_rfi_report_templates_template FOREIGN KEY (template_id) REFERENCES public.templates(id) ON DELETE CASCADE;


--
-- Name: user_project_rfi_report_templates fk_user_project_rfi_report_templates_user; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_project_rfi_report_templates
    ADD CONSTRAINT fk_user_project_rfi_report_templates_user FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: user_project_roles fk_user_project_roles_project; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_project_roles
    ADD CONSTRAINT fk_user_project_roles_project FOREIGN KEY (project_id) REFERENCES public.projects(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: user_organization_roles fk_users_organization_roles; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_organization_roles
    ADD CONSTRAINT fk_users_organization_roles FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: user_project_roles fk_users_project_roles_user; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_project_roles
    ADD CONSTRAINT fk_users_project_roles_user FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: group_roles group_roles_group_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.group_roles
    ADD CONSTRAINT group_roles_group_id_fkey FOREIGN KEY (group_id) REFERENCES public.groups(id) ON DELETE CASCADE;


--
-- Name: group_roles group_roles_role_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.group_roles
    ADD CONSTRAINT group_roles_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.roles(id) ON DELETE CASCADE;


--
-- Name: groups groups_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.groups
    ADD CONSTRAINT groups_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: permission_roles permission_roles_permission_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permission_roles
    ADD CONSTRAINT permission_roles_permission_id_fkey FOREIGN KEY (permission_id) REFERENCES public.permissions(id) ON DELETE CASCADE;


--
-- Name: permission_roles permission_roles_role_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permission_roles
    ADD CONSTRAINT permission_roles_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.roles(id) ON DELETE CASCADE;


--
-- Name: permissions permissions_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permissions
    ADD CONSTRAINT permissions_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: project_applicable_laws project_applicable_laws_creator_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_applicable_laws
    ADD CONSTRAINT project_applicable_laws_creator_id_fkey FOREIGN KEY (creator_id) REFERENCES public.users(id);


--
-- Name: project_applicable_laws project_applicable_laws_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_applicable_laws
    ADD CONSTRAINT project_applicable_laws_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id);


--
-- Name: project_applicable_laws project_applicable_laws_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_applicable_laws
    ADD CONSTRAINT project_applicable_laws_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id);


--
-- Name: questionnaire_set_owners questionnaire_set_owners_questionnaire_set_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.questionnaire_set_owners
    ADD CONSTRAINT questionnaire_set_owners_questionnaire_set_id_fkey FOREIGN KEY (questionnaire_set_id) REFERENCES public.questionnaire_sets(id);


--
-- Name: questionnaire_set_owners questionnaire_set_owners_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.questionnaire_set_owners
    ADD CONSTRAINT questionnaire_set_owners_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: questionnaire_set_questionnaires questionnaire_set_questions_creator_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.questionnaire_set_questionnaires
    ADD CONSTRAINT questionnaire_set_questions_creator_id_fkey FOREIGN KEY (creator_id) REFERENCES public.users(id);


--
-- Name: questionnaire_set_questionnaires questionnaire_set_questions_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.questionnaire_set_questionnaires
    ADD CONSTRAINT questionnaire_set_questions_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id);


--
-- Name: questionnaire_set_questionnaires questionnaire_set_questions_questionnaire_set_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.questionnaire_set_questionnaires
    ADD CONSTRAINT questionnaire_set_questions_questionnaire_set_id_fkey FOREIGN KEY (questionnaire_set_id) REFERENCES public.questionnaire_sets(id);


--
-- Name: questionnaire_set_versions questionnaire_set_versions_creator_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.questionnaire_set_versions
    ADD CONSTRAINT questionnaire_set_versions_creator_id_fkey FOREIGN KEY (creator_id) REFERENCES public.users(id);


--
-- Name: questionnaire_set_versions questionnaire_set_versions_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.questionnaire_set_versions
    ADD CONSTRAINT questionnaire_set_versions_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id);


--
-- Name: questionnaire_set_versions questionnaire_set_versions_questionnaire_set_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.questionnaire_set_versions
    ADD CONSTRAINT questionnaire_set_versions_questionnaire_set_id_fkey FOREIGN KEY (questionnaire_set_id) REFERENCES public.questionnaire_sets(id);


--
-- Name: questionnaire_sets questionnaire_sets_creator_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.questionnaire_sets
    ADD CONSTRAINT questionnaire_sets_creator_id_fkey FOREIGN KEY (creator_id) REFERENCES public.users(id);


--
-- Name: questionnaire_sets questionnaire_sets_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.questionnaire_sets
    ADD CONSTRAINT questionnaire_sets_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id);


--
-- Name: resource_type_actions resource_type_actions_resource_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_type_actions
    ADD CONSTRAINT resource_type_actions_resource_type_id_fkey FOREIGN KEY (resource_type_id) REFERENCES public.resource_types(id) ON DELETE CASCADE;


--
-- Name: resource_type_group_resource_types resource_type_group_resource_types_resource_type_group_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_type_group_resource_types
    ADD CONSTRAINT resource_type_group_resource_types_resource_type_group_id_fkey FOREIGN KEY (resource_type_group_id) REFERENCES public.resource_type_groups(id) ON DELETE CASCADE;


--
-- Name: resource_type_group_resource_types resource_type_group_resource_types_resource_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_type_group_resource_types
    ADD CONSTRAINT resource_type_group_resource_types_resource_type_id_fkey FOREIGN KEY (resource_type_id) REFERENCES public.resource_types(id) ON DELETE CASCADE;


--
-- Name: rfi_assigned_users rfi_assigned_users_rfi_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rfi_assigned_users
    ADD CONSTRAINT rfi_assigned_users_rfi_id_fkey FOREIGN KEY (rfi_id) REFERENCES public.rfis(id);


--
-- Name: rfi_assigned_users rfi_assigned_users_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rfi_assigned_users
    ADD CONSTRAINT rfi_assigned_users_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: rfi_related_documents rfi_related_documents_document_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rfi_related_documents
    ADD CONSTRAINT rfi_related_documents_document_id_fkey FOREIGN KEY (document_id) REFERENCES public.documents(id);


--
-- Name: rfi_related_documents rfi_related_documents_rfi_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rfi_related_documents
    ADD CONSTRAINT rfi_related_documents_rfi_id_fkey FOREIGN KEY (rfi_id) REFERENCES public.rfis(id) ON DELETE CASCADE;


--
-- Name: rfi_responses rfi_responses_respondent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rfi_responses
    ADD CONSTRAINT rfi_responses_respondent_id_fkey FOREIGN KEY (respondent_id) REFERENCES public.users(id);


--
-- Name: rfi_responses rfi_responses_rfi_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rfi_responses
    ADD CONSTRAINT rfi_responses_rfi_id_fkey FOREIGN KEY (rfi_id) REFERENCES public.rfis(id) ON DELETE CASCADE;


--
-- Name: rfis rfis_created_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rfis
    ADD CONSTRAINT rfis_created_by_id_fkey FOREIGN KEY (created_by_id) REFERENCES public.users(id);


--
-- Name: rfis rfis_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rfis
    ADD CONSTRAINT rfis_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id);


--
-- Name: rfis rfis_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rfis
    ADD CONSTRAINT rfis_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id);


--
-- Name: roles roles_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: supplier_certificates supplier_certificates_supplier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_certificates
    ADD CONSTRAINT supplier_certificates_supplier_id_fkey FOREIGN KEY (supplier_id) REFERENCES public.suppliers(id);


--
-- Name: supplier_relationships supplier_relationships_parent_supplier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_relationships
    ADD CONSTRAINT supplier_relationships_parent_supplier_id_fkey FOREIGN KEY (parent_supplier_id) REFERENCES public.suppliers(id);


--
-- Name: supplier_relationships supplier_relationships_supplier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_relationships
    ADD CONSTRAINT supplier_relationships_supplier_id_fkey FOREIGN KEY (supplier_id) REFERENCES public.suppliers(id);


--
-- Name: suppliers suppliers_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suppliers
    ADD CONSTRAINT suppliers_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id);


--
-- Name: suppliers suppliers_parent_supplier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suppliers
    ADD CONSTRAINT suppliers_parent_supplier_id_fkey FOREIGN KEY (parent_supplier_id) REFERENCES public.suppliers(id);


--
-- Name: suppliers suppliers_vendor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suppliers
    ADD CONSTRAINT suppliers_vendor_id_fkey FOREIGN KEY (vendor_id) REFERENCES public.vendors(id);


--
-- Name: task_assignees task_assignees_task_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_assignees
    ADD CONSTRAINT task_assignees_task_id_fkey FOREIGN KEY (task_id) REFERENCES public.tasks(id) ON DELETE CASCADE;


--
-- Name: task_assignees task_assignees_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_assignees
    ADD CONSTRAINT task_assignees_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: task_documents task_documents_document_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_documents
    ADD CONSTRAINT task_documents_document_id_fkey FOREIGN KEY (document_id) REFERENCES public.documents(id) ON DELETE CASCADE;


--
-- Name: task_documents task_documents_task_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_documents
    ADD CONSTRAINT task_documents_task_id_fkey FOREIGN KEY (task_id) REFERENCES public.tasks(id) ON DELETE CASCADE;


--
-- Name: task_key_issues task_key_issues_project_key_issue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_key_issues
    ADD CONSTRAINT task_key_issues_project_key_issue_id_fkey FOREIGN KEY (project_key_issue_id) REFERENCES public.project_key_issues(id) ON DELETE CASCADE;


--
-- Name: task_key_issues task_key_issues_task_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_key_issues
    ADD CONSTRAINT task_key_issues_task_id_fkey FOREIGN KEY (task_id) REFERENCES public.tasks(id) ON DELETE CASCADE;


--
-- Name: tasks tasks_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id);


--
-- Name: user_document_assignments user_document_assignments_assigned_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_document_assignments
    ADD CONSTRAINT user_document_assignments_assigned_by_fkey FOREIGN KEY (assigned_by) REFERENCES public.users(id);


--
-- Name: user_document_assignments user_document_assignments_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_document_assignments
    ADD CONSTRAINT user_document_assignments_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id);


--
-- Name: user_groups user_groups_group_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_groups
    ADD CONSTRAINT user_groups_group_id_fkey FOREIGN KEY (group_id) REFERENCES public.groups(id) ON DELETE CASCADE;


--
-- Name: user_groups user_groups_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_groups
    ADD CONSTRAINT user_groups_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: user_permissions user_permissions_permission_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_permissions
    ADD CONSTRAINT user_permissions_permission_id_fkey FOREIGN KEY (permission_id) REFERENCES public.permissions(id) ON DELETE CASCADE;


--
-- Name: user_permissions user_permissions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_permissions
    ADD CONSTRAINT user_permissions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: user_roles user_roles_role_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.roles(id) ON DELETE CASCADE;


--
-- Name: user_roles user_roles_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: vendors vendors_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vendors
    ADD CONSTRAINT vendors_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id);


--
-- Name: vendors vendors_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vendors
    ADD CONSTRAINT vendors_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- PostgreSQL database dump complete
--


